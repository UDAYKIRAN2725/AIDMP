import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { eventBus } from '../realtime/event-bus';
import { logActivity } from './activity.service';
import { isLost } from './worker.service';

export type RecoveryOutcome = 'requeued' | 'failed' | 'cancelled' | 'skipped';

/**
 * Takes a job back from an agent session that is gone.
 *  - the user had asked to stop it: it is cancelled
 *  - it already lost its session MAX_JOB_ATTEMPTS times: it fails (unless the user forces a requeue)
 *  - otherwise it goes back to the queue with a note for the next session
 * Work the dead session left half-done is cleaned up so the dashboard doesn't show ghosts.
 */
export async function recoverJob(jobId: string, opts: { force?: boolean; reason: string }): Promise<RecoveryOutcome> {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || (job.status !== 'RUNNING' && job.status !== 'PAUSED')) return 'skipped';

  const orphaned = await prisma.task.findMany({
    where: { projectId: job.projectId, status: { in: ['IN_PROGRESS', 'IN_REVIEW', 'TESTING'] } },
    select: { id: true, number: true },
    orderBy: { number: 'asc' },
  });

  let outcome: Exclude<RecoveryOutcome, 'skipped'>;
  let data: Prisma.JobUpdateManyMutationInput & { workerId?: null };
  const attemptsLeft = job.attempts < env.MAX_JOB_ATTEMPTS;
  if (job.cancelRequested) {
    outcome = 'cancelled';
    data = { status: 'CANCELLED', finishedAt: new Date(), summary: 'Stopped while the agent session was offline.', pauseRequested: false, cancelRequested: false, pauseReason: null };
  } else if (!attemptsLeft && !opts.force) {
    outcome = 'failed';
    data = {
      status: 'FAILED',
      finishedAt: new Date(),
      summary: `The agent session was lost ${job.attempts} times, so AIDMP stopped retrying. Check Kiro, then queue the work again.`,
      pauseRequested: false,
      pauseReason: null,
    };
  } else {
    outcome = 'requeued';
    const tasks = orphaned.length ? `tasks ${orphaned.map((t) => `#${t.number}`).join(', ')} were in progress and were reset to To Do` : 'no task was in progress';
    data = {
      status: 'QUEUED',
      startedAt: null,
      runBaselineAt: null,
      cancelRequested: false,
      // A paused job stays "pause requested", so the next session pauses at its first checkpoint instead of running on.
      pauseRequested: job.status === 'PAUSED' || job.pauseRequested,
      recoveryNote: `This is attempt ${job.attempts + 1} of ${env.MAX_JOB_ATTEMPTS}. The previous agent session was lost (${opts.reason}): ${tasks}. Check the branch and workspace for partial work before you redo anything, and continue from there.`,
    };
  }

  // Conditional on the job still being with the same worker, so a session that just came back isn't robbed.
  const { count } = await prisma.job.updateMany({
    where: { id: jobId, status: { in: ['RUNNING', 'PAUSED'] }, workerId: job.workerId },
    data: { ...data, ...(outcome === 'requeued' ? { workerId: null } : {}) },
  });
  if (count === 0) return 'skipped';

  // Clean up what the lost session left behind.
  await prisma.task.updateMany({ where: { id: { in: orphaned.map((t) => t.id) } }, data: { status: 'TODO' } });
  await prisma.$executeRaw`
    UPDATE "agent_executions"
    SET "status" = 'FAILED', "finishedAt" = now(), "summary" = 'Agent session lost',
        "durationMs" = LEAST(2000000000, (EXTRACT(EPOCH FROM (now() - "startedAt")) * 1000)::bigint)::int
    WHERE "finishedAt" IS NULL
      AND ("agentId" IN (SELECT "id" FROM "agents" WHERE "projectId" = ${job.projectId}::uuid)
        OR "taskId" IN (SELECT "id" FROM "tasks" WHERE "projectId" = ${job.projectId}::uuid))`;
  await prisma.agent.updateMany({ where: { projectId: job.projectId, status: { in: ['WORKING', 'WAITING'] } }, data: { status: 'IDLE', currentTaskId: null } });

  const message =
    outcome === 'requeued'
      ? `The agent session was lost (${opts.reason}). The build is back in the queue, attempt ${job.attempts + 1} of ${env.MAX_JOB_ATTEMPTS}.`
      : outcome === 'failed'
        ? `The agent session was lost ${job.attempts} times. The job failed.`
        : 'The agent session was lost. The job was cancelled as requested.';
  await logActivity({ projectId: job.projectId, actorType: 'SYSTEM', actorName: 'AIDMP', action: `job.recovered.${outcome}`, message, metadata: { jobId } });
  eventBus.publish('job.updated', { id: jobId }, job.projectId);
  if (outcome === 'requeued') eventBus.publish('job.created', { id: jobId }, job.projectId); // wake any waiting worker
  logger.warn({ jobId, outcome, reason: opts.reason }, 'Recovered a job from a lost agent session');
  return outcome;
}

// ───────── Background check ─────────

let running = false;

async function recoverLostJobs() {
  const jobs = await prisma.job.findMany({ where: { status: { in: ['RUNNING', 'PAUSED'] } }, include: { worker: true } });
  for (const job of jobs) {
    if (!job.worker) {
      await recoverJob(job.id, { reason: 'no agent session is attached' });
    } else if (isLost(job.worker)) {
      await recoverJob(job.id, { reason: `${job.worker.name} stopped responding` });
    }
  }
}

/** Forget sessions nobody has used for a week, so the list in Settings stays short. */
async function pruneOldWorkers() {
  const cutoff = new Date(Date.now() - 7 * 86_400_000);
  await prisma.worker.deleteMany({ where: { lastSeenAt: { lt: cutoff }, jobs: { none: { status: { in: ['RUNNING', 'PAUSED'] } } } } });
}

/**
 * Starts the periodic recovery check. Returns a function that stops it.
 *
 * Two guards keep healthy sessions from being treated as dead:
 *  - after AIDMP starts, nothing is recovered until sessions have had time to check in;
 *  - if the clock jumps (the computer was asleep), the check pauses again for the same time.
 */
export function startReaper() {
  if (env.REAPER_INTERVAL_SEC === 0) {
    logger.info('Automatic job recovery is off (REAPER_INTERVAL_SEC=0)');
    return () => undefined;
  }
  const intervalMs = env.REAPER_INTERVAL_SEC * 1000;
  const quietMs = (env.RECOVERY_GRACE_SEC + env.WORKER_ONLINE_WINDOW_SEC) * 1000;
  let last = Date.now();
  let quietUntil = last + quietMs;

  const timer = setInterval(async () => {
    const now = Date.now();
    if (now - last > intervalMs * 2 + 5000) {
      quietUntil = now + quietMs;
      logger.info('Clock jump detected (sleep?). Pausing automatic recovery while sessions check in.');
    }
    last = now;
    if (now < quietUntil || running) return;
    running = true;
    try {
      await recoverLostJobs();
      await pruneOldWorkers();
    } catch (err) {
      logger.error({ err }, 'Job recovery check failed');
    } finally {
      running = false;
    }
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
