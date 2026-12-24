import type { Job, Project, Worker } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { badRequest, conflict, notFound } from '../lib/errors';

/**
 * How long without a ping before a worker counts as offline. A session that sends heartbeats is judged by its own
 * promise (3 missed beats). One that doesn't (older plugin) gets the long window, because it only pings when it
 * calls a tool and can be busy for minutes.
 */
export const onlineWindowMs = (w: Pick<Worker, 'heartbeatSec'>) =>
  (w.heartbeatSec ? Math.max(w.heartbeatSec * 3, env.WORKER_MIN_WINDOW_SEC) : env.WORKER_ONLINE_WINDOW_SEC) * 1000;

const silentForMs = (w: Pick<Worker, 'lastSeenAt'>) => Date.now() - w.lastSeenAt.getTime();

export const isOnline = (w: Pick<Worker, 'lastSeenAt' | 'heartbeatSec'>) => silentForMs(w) < onlineWindowMs(w);

/** Offline for longer than the recovery grace: its job can be taken back. */
export const isLost = (w: Pick<Worker, 'lastSeenAt' | 'heartbeatSec'>) => silentForMs(w) >= onlineWindowMs(w) + env.RECOVERY_GRACE_SEC * 1000;

type WorkerWithProject = Worker & { project?: Pick<Project, 'id' | 'name'> | null };

export function toWorkerDto(w: WorkerWithProject, currentJob?: (Job & { project: Pick<Project, 'id' | 'name'> }) | null) {
  return {
    id: w.id,
    name: w.name,
    kind: w.kind,
    workspacePath: w.workspacePath,
    lastSeenAt: w.lastSeenAt,
    online: isOnline(w),
    projectId: w.projectId,
    project: w.project ? { id: w.project.id, name: w.project.name } : null,
    currentJob: currentJob
      ? { id: currentJob.id, status: currentJob.status, type: currentJob.type, project: currentJob.project }
      : null,
  };
}

const withProject = { project: { select: { id: true, name: true } } } as const;

async function assertProject(projectId: string) {
  if (!(await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } }))) throw badRequest('Project does not exist');
}

/**
 * Same (name, workspacePath) always maps to the same worker, so a new chat in the same folder reconnects.
 * `projectId` pins the session to one project; leaving it out keeps an existing pin, `null` removes it.
 */
export async function registerWorker(input: { name: string; workspacePath: string; kind: string; heartbeatSec?: number; projectId?: string | null }) {
  if (input.projectId) await assertProject(input.projectId);
  const { projectId, ...rest } = input;
  const worker = await prisma.worker.upsert({
    where: { name_workspacePath: { name: input.name, workspacePath: input.workspacePath } },
    create: { ...rest, heartbeatSec: input.heartbeatSec ?? null, projectId: projectId ?? null, lastSeenAt: new Date() },
    update: { kind: input.kind, heartbeatSec: input.heartbeatSec ?? null, lastSeenAt: new Date(), ...(projectId !== undefined ? { projectId } : {}) },
    include: withProject,
  });
  const current = await prisma.job.findFirst({
    where: { workerId: worker.id, status: { in: ['RUNNING', 'PAUSED'] } },
    include: { project: { select: { id: true, name: true } } },
  });
  return toWorkerDto(worker, current);
}

/** Pins a session to one project, or frees it (null). Takes effect at its next job pickup. */
export async function bindWorker(id: string, projectId: string | null) {
  await getWorkerOrThrow(id);
  if (projectId) await assertProject(projectId);
  const worker = await prisma.worker.update({ where: { id }, data: { projectId }, include: withProject });
  const current = await prisma.job.findFirst({
    where: { workerId: id, status: { in: ['RUNNING', 'PAUSED'] } },
    include: { project: { select: { id: true, name: true } } },
  });
  return toWorkerDto(worker, current);
}

export async function listWorkers() {
  const workers = await prisma.worker.findMany({ orderBy: { lastSeenAt: 'desc' }, take: 50, include: withProject });
  const jobs = await prisma.job.findMany({
    where: { workerId: { in: workers.map((w) => w.id) }, status: { in: ['RUNNING', 'PAUSED'] } },
    include: { project: { select: { id: true, name: true } } },
  });
  const byWorker = new Map(jobs.map((j) => [j.workerId, j]));
  return workers.map((w) => toWorkerDto(w, byWorker.get(w.id)));
}

export async function getWorkerOrThrow(id: string) {
  const w = await prisma.worker.findUnique({ where: { id } });
  if (!w) throw notFound('Worker');
  return w;
}

export async function deleteWorker(id: string) {
  await getWorkerOrThrow(id);
  const active = await prisma.job.findFirst({ where: { workerId: id, status: { in: ['RUNNING', 'PAUSED'] } } });
  if (active) throw conflict('This session has an active job. Requeue or cancel the job first.');
  await prisma.worker.delete({ where: { id } });
}

/** Marks a worker as seen. Called for every agent request that carries the X-AIDMP-Worker header. */
export async function touchWorker(id: string) {
  const { count } = await prisma.worker.updateMany({ where: { id }, data: { lastSeenAt: new Date() } });
  return count;
}

/** The plugin's explicit keep-alive. 404 tells it the session was removed, so it registers again. */
export async function heartbeat(id: string) {
  if ((await touchWorker(id)) === 0) throw notFound('Worker');
  return { ok: true };
}
