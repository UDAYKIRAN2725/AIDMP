import { randomUUID } from 'node:crypto';
import type { Job, JobPriority, JobStatus, JobType, Prisma, Project, Worker } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, notFound } from '../lib/errors';
import { eventBus } from '../realtime/event-bus';
import { waitForEvent } from '../realtime/wait';
import { logActivity } from './activity.service';
import { takeUndeliveredNotes } from './note.service';
import { recoverJob } from './recovery.service';
import { getSettings } from './settings.service';
import { getWorkerOrThrow, isOnline } from './worker.service';

const ACTIVE: JobStatus[] = ['QUEUED', 'RUNNING', 'PAUSED'];
const jobInclude = {
  project: { select: { id: true, name: true, description: true, gitRepoUrl: true, kind: true } },
  worker: true,
} satisfies Prisma.JobInclude;

type JobFull = Job & { project: Pick<Project, 'id' | 'name' | 'description' | 'gitRepoUrl' | 'kind'>; worker: Worker | null };

export function toJobDto(j: JobFull) {
  return {
    id: j.id,
    projectId: j.projectId,
    type: j.type,
    status: j.status,
    priority: j.priority,
    title: j.title,
    instructions: j.instructions,
    branchName: j.branchName,
    prUrl: j.prUrl,
    pauseRequested: j.pauseRequested,
    cancelRequested: j.cancelRequested,
    summary: j.summary,
    attempts: j.attempts,
    maxAttempts: env.MAX_JOB_ATTEMPTS,
    recoveryNote: j.recoveryNote,
    pauseReason: j.pauseReason,
    createdAt: j.createdAt,
    startedAt: j.startedAt,
    finishedAt: j.finishedAt,
    project: { id: j.project.id, name: j.project.name },
    worker: j.worker
      ? { id: j.worker.id, name: j.worker.name, workspacePath: j.worker.workspacePath, lastSeenAt: j.worker.lastSeenAt, online: isOnline(j.worker) }
      : null,
  };
}

const changed = (j: { id: string; projectId: string }) => eventBus.publish('job.updated', { id: j.id }, j.projectId);

export async function getJob(id: string) {
  const job = await prisma.job.findUnique({ where: { id }, include: jobInclude });
  if (!job) throw notFound('Job');
  return job;
}

export async function listJobs(params: { projectId?: string; status?: JobStatus; limit?: number }) {
  const jobs = await prisma.job.findMany({
    where: { projectId: params.projectId, status: params.status },
    orderBy: { createdAt: 'desc' },
    take: params.limit ?? 30,
    include: jobInclude,
  });
  return jobs.map(toJobDto);
}

// ───────── UI actions ─────────

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'change';

const CREATED_MESSAGE: Record<JobType, string> = {
  BUILD_PROJECT: 'Queued a project build for the agent',
  ANALYZE_REPO: 'Queued a repository analysis for the agent',
  FEATURE: 'Queued a feature request for the agent',
  BUGFIX: 'Queued a bug fix for the agent',
};

export async function createJob(projectId: string, input: { type: JobType; title?: string | null; instructions?: string | null; priority?: JobPriority }) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, include: { _count: { select: { documents: true } } } });
  if (!project) throw notFound('Project');

  const title = input.title?.trim() || null;
  const instructions = input.instructions?.trim() || null;
  if (input.type === 'BUILD_PROJECT' && project._count.documents === 0) {
    throw badRequest('Upload the SOW to this project first. The agent builds the project from it.');
  }
  if (input.type !== 'BUILD_PROJECT' && !project.gitRepoUrl) {
    throw badRequest('Add the Git repository URL to this project first. The agent works on the existing code in that repository.');
  }
  if ((input.type === 'FEATURE' || input.type === 'BUGFIX') && (!title || !instructions)) {
    throw badRequest(`A ${input.type === 'FEATURE' ? 'feature' : 'bug fix'} needs a title and a description.`);
  }
  const active = await prisma.job.findFirst({ where: { projectId, status: { in: ACTIVE } } });
  if (active) throw conflict(`This project already has a ${active.status.toLowerCase()} job. Finish or cancel it first.`);

  const id = randomUUID();
  // Each feature or bugfix gets its own branch, so the work can be reviewed as a pull request.
  // The prefix comes from the project's settings ("feature" and "fix" by default).
  const settings = await getSettings(projectId);
  const prefix = input.type === 'FEATURE' ? settings.featureBranchPrefix : settings.bugfixBranchPrefix;
  const branchName = input.type === 'FEATURE' || input.type === 'BUGFIX' ? `${prefix}/${slug(title!)}-${id.slice(0, 6)}` : null;

  const job = await prisma.job.create({
    data: { id, projectId, type: input.type, title, instructions, branchName, priority: input.priority ?? 'NORMAL' },
    include: jobInclude,
  });
  await logActivity({ projectId, action: 'job.created', message: `${CREATED_MESSAGE[input.type]}${title ? `: ${title}` : ''}`, metadata: { jobId: job.id } });
  eventBus.publish('job.created', { id: job.id }, projectId);
  return toJobDto(job);
}

export async function pauseJob(id: string) {
  const job = await getJob(id);
  if (job.status === 'PAUSED' || (job.status === 'RUNNING' && job.pauseRequested)) return toJobDto(job);
  if (job.status !== 'RUNNING') throw conflict(job.status === 'QUEUED' ? 'The job has not started yet. Cancel it instead.' : `A ${job.status.toLowerCase()} job cannot be paused.`);
  const updated = await prisma.job.update({ where: { id }, data: { pauseRequested: true }, include: jobInclude });
  await logActivity({ projectId: job.projectId, action: 'job.pause_requested', message: 'Pause requested. The agent stops after its current step.', metadata: { jobId: id } });
  changed(updated);
  return toJobDto(updated);
}

export async function resumeJob(id: string) {
  const job = await getJob(id);
  if (job.status !== 'PAUSED' && !(job.status === 'RUNNING' && job.pauseRequested)) throw conflict('The job is not paused.');
  const updated = await prisma.job.update({ where: { id }, data: { pauseRequested: false, status: 'RUNNING', pauseReason: null, runBaselineAt: new Date() }, include: jobInclude });
  await logActivity({ projectId: job.projectId, action: 'job.resumed', message: 'Resumed the build', metadata: { jobId: id } });
  changed(updated);
  return toJobDto(updated);
}

export async function cancelJob(id: string) {
  const job = await getJob(id);
  if (!ACTIVE.includes(job.status)) throw conflict(`The job is already ${job.status.toLowerCase()}.`);
  // Nobody is listening if the job is still queued or its agent session is offline: finish it right away.
  const nobodyListening = job.status === 'QUEUED' || !job.worker || !isOnline(job.worker);
  const data: Prisma.JobUpdateInput = nobodyListening
    ? { status: 'CANCELLED', finishedAt: new Date(), pauseRequested: false }
    : { cancelRequested: true, pauseRequested: false }; // the agent sees this at its next checkpoint and stops
  const updated = await prisma.job.update({ where: { id }, data, include: jobInclude });
  await logActivity({
    projectId: job.projectId,
    action: nobodyListening ? 'job.cancelled' : 'job.cancel_requested',
    message: nobodyListening ? 'Cancelled the build' : 'Stop requested. The agent stops at its next checkpoint.',
    metadata: { jobId: id },
  });
  changed(updated);
  return toJobDto(updated);
}

/** Hands a stuck job (worker gone offline) back to the queue so another session can pick it up. */
export async function requeueJob(id: string) {
  const job = await getJob(id);
  if (job.status !== 'RUNNING' && job.status !== 'PAUSED') throw conflict('Only a running or paused job can be requeued.');
  if (job.worker && isOnline(job.worker)) throw conflict('The agent session is still connected. Pause or cancel the job instead.');
  // The user decided: requeue even if the job already used up its automatic attempts.
  await recoverJob(id, { force: true, reason: 'requeued by the user' });
  return toJobDto(await getJob(id));
}

/** Moves a queued job to the front (HIGH) or back to normal order. */
export async function prioritizeJob(id: string, priority: JobPriority) {
  const job = await getJob(id);
  if (job.status !== 'QUEUED') throw conflict('Only a queued job can change its place in the queue.');
  if (job.priority === priority) return toJobDto(job);
  const updated = await prisma.job.update({ where: { id }, data: { priority }, include: jobInclude });
  await logActivity({ projectId: job.projectId, action: 'job.prioritized', message: priority === 'HIGH' ? 'Moved the job to the front of the queue' : 'Put the job back in normal queue order', metadata: { jobId: id } });
  changed(updated);
  return toJobDto(updated);
}

/**
 * The waiting jobs in the order sessions will pick them up, with the number of sessions that could take each one.
 * 0 eligible sessions means it waits until a session connects or is freed.
 */
export async function getQueue() {
  const [queued, workers, busy] = await Promise.all([
    prisma.job.findMany({ where: { status: 'QUEUED' }, orderBy: QUEUE_ORDER, include: jobInclude }),
    prisma.worker.findMany(),
    prisma.job.findMany({ where: { status: { in: ['RUNNING', 'PAUSED'] } }, select: { workerId: true } }),
  ]);
  const busyIds = new Set(busy.map((j) => j.workerId));
  const idle = workers.filter((w) => isOnline(w) && !busyIds.has(w.id));
  return queued.map((j, i) => ({
    position: i + 1,
    eligibleSessions: idle.filter((w) => !w.projectId || w.projectId === j.projectId).length,
    job: toJobDto(j),
  }));
}

// ───────── Agent (worker) actions ─────────

/** Queue order: HIGH priority first, then oldest first. */
const QUEUE_ORDER = [{ priority: 'desc' as const }, { createdAt: 'asc' as const }];

async function tryClaim(workerId: string, projectId?: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const next = await prisma.job.findFirst({ where: { status: 'QUEUED', cancelRequested: false, ...(projectId ? { projectId } : {}) }, orderBy: QUEUE_ORDER });
    if (!next) return null;
    // Conditional update: if another worker claimed it first, count is 0 and we try the next one.
    const now = new Date();
    const { count } = await prisma.job.updateMany({
      where: { id: next.id, status: 'QUEUED' },
      data: { status: 'RUNNING', workerId, startedAt: now, runBaselineAt: now, attempts: { increment: 1 } },
    });
    if (count === 1) return getJob(next.id);
  }
  return null;
}

async function jobForWorker(job: JobFull, resumed: boolean) {
  return {
    resumed,
    // The user's rules for this project (autonomy, retry limit, branch prefixes, guidelines).
    settings: await getSettings(job.projectId),
    job: {
      id: job.id,
      type: job.type,
      status: job.status,
      title: job.title,
      instructions: job.instructions,
      branchName: job.branchName,
      project: job.project,
      // More than one attempt means a previous session was lost: `recoveryNote` says what happened.
      attempt: job.attempts,
      maxAttempts: env.MAX_JOB_ATTEMPTS,
      recoveryNote: job.recoveryNote,
    },
  };
}

/** Long-poll: returns the worker's unfinished job, or claims the oldest queued one, or `null` after the timeout. */
export async function claimNextJob(workerId: string, timeoutSec: number, signal: AbortSignal, projectId?: string) {
  const worker = await getWorkerOrThrow(workerId);
  const mine = await prisma.job.findFirst({ where: { workerId, status: { in: ['RUNNING', 'PAUSED'] } }, include: jobInclude });
  if (mine) return await jobForWorker(mine, true);

  const deadline = Date.now() + timeoutSec * 1000;
  for (;;) {
    // A session pinned to a project only takes that project's jobs. Re-read it every round, so a pin set in the UI applies at once.
    const pinned = (await getWorkerOrThrow(workerId)).projectId;
    const claimed = pinned && projectId && pinned !== projectId ? null : await tryClaim(workerId, pinned ?? projectId);
    if (claimed) {
      await logActivity({ projectId: claimed.projectId, actorType: 'AGENT', actorName: worker.name, action: 'job.started', message: `${worker.name} picked up the build`, metadata: { jobId: claimed.id } });
      changed(claimed);
      return await jobForWorker(claimed, false);
    }
    const left = deadline - Date.now();
    if (left <= 0 || signal.aborted) return { resumed: false, job: null };
    // Wake on new/changed jobs; also re-check every 5 s in case an event was missed.
    await waitForEvent((e) => e.type === 'job.created' || e.type === 'job.updated', Math.min(left, 5000), signal);
  }
}

/**
 * The agent calls this between tasks. It tells the agent to continue, to stop, or (while paused) blocks up to
 * `timeoutSec` and reports `paused` so the agent calls again.
 */
export async function checkpoint(id: string, workerId: string | undefined, timeoutSec: number, signal: AbortSignal) {
  const deadline = Date.now() + timeoutSec * 1000;
  for (;;) {
    let job = await getJob(id);
    if (workerId && job.workerId && job.workerId !== workerId) return { action: 'stop' as const, reason: 'This job is assigned to another agent session.' };
    if (!ACTIVE.includes(job.status)) return { action: 'stop' as const, reason: `The job is ${job.status.toLowerCase()}.` };
    if (job.cancelRequested) return { action: 'stop' as const, reason: 'The user asked to stop this job.' };

    if (job.pauseRequested && job.status === 'RUNNING') {
      job = (await prisma.job.update({ where: { id }, data: { status: 'PAUSED', pauseReason: 'USER' }, include: jobInclude })) as JobFull;
      await logActivity({ projectId: job.projectId, action: 'job.paused', message: 'The build is paused', metadata: { jobId: id } });
      changed(job);
    }

    // Run-time limit: when the window is used up, pause instead of stopping, so the user decides whether it goes on.
    if (job.status === 'RUNNING') {
      const { maxRunMinutes } = await getSettings(job.projectId);
      const since = (job.runBaselineAt ?? job.startedAt ?? job.createdAt).getTime();
      if (maxRunMinutes && Date.now() - since > maxRunMinutes * 60_000) {
        job = (await prisma.job.update({ where: { id }, data: { status: 'PAUSED', pauseReason: 'TIME_LIMIT' }, include: jobInclude })) as JobFull;
        await logActivity({
          projectId: job.projectId,
          actorType: 'SYSTEM',
          actorName: 'AIDMP',
          action: 'job.time_limit',
          message: `The ${maxRunMinutes}-minute run-time limit was reached, so the job is paused. Resume to give it another ${maxRunMinutes} minutes, or stop it.`,
          metadata: { jobId: id },
        });
        changed(job);
      }
    }
    if (job.status !== 'PAUSED') {
      // Steering from the UI: notes the user wrote since the last checkpoint, plus the current project settings.
      const newNotes = await takeUndeliveredNotes(job.projectId);
      return { action: 'continue' as const, instructions: job.instructions, settings: await getSettings(job.projectId), newNotes };
    }

    const left = deadline - Date.now();
    if (left <= 0 || signal.aborted) {
      return {
        action: 'paused' as const,
        reason: job.pauseReason ?? 'USER',
        message: job.pauseReason === 'TIME_LIMIT' ? 'The run-time limit was reached. Do nothing; call aidmp_job_checkpoint again until the user resumes or stops the job.' : 'The user paused this job. Do nothing; call aidmp_job_checkpoint again.',
      };
    }
    await waitForEvent((e) => e.type === 'job.updated' && (e.payload as { id: string }).id === id, Math.min(left, 5000), signal);
  }
}

export async function completeJob(id: string, workerId: string | undefined, input: { status: 'COMPLETED' | 'FAILED' | 'CANCELLED'; summary?: string | null; prUrl?: string | null }) {
  const job = await getJob(id);
  if (!ACTIVE.includes(job.status) || job.status === 'QUEUED') throw conflict(`The job is already ${job.status.toLowerCase()}.`);
  if (workerId && job.workerId && job.workerId !== workerId) throw conflict('This job is assigned to another agent session.');
  const updated = await prisma.job.update({
    where: { id },
    data: { status: input.status, summary: input.summary ?? null, prUrl: input.prUrl ?? null, finishedAt: new Date(), pauseRequested: false, cancelRequested: false },
    include: jobInclude,
  });
  await logActivity({
    projectId: job.projectId,
    actorType: 'AGENT',
    actorName: job.worker?.name ?? 'Agent',
    action: `job.${input.status.toLowerCase()}`,
    message: `Build ${input.status.toLowerCase()}${input.summary ? `: ${input.summary.slice(0, 200)}` : ''}`,
    metadata: { jobId: id },
  });
  changed(updated);
  return toJobDto(updated);
}
