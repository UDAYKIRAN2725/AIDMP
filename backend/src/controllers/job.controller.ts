import type { Request } from 'express';
import { asyncHandler } from '../lib/async-handler';
import { getQuery } from '../middleware/validate';
import * as jobs from '../services/job.service';
import * as workers from '../services/worker.service';

const workerHeader = (req: Request) => req.header('x-aidmp-worker') ?? undefined;

/** Aborts when the HTTP client disconnects, so long-polls don't keep running for a caller that's gone. */
function disconnectSignal(req: Request) {
  const ac = new AbortController();
  req.on('close', () => ac.abort());
  return ac.signal;
}

// UI
export const create = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await jobs.createJob(req.params.id, req.body) });
});
export const list = asyncHandler(async (req, res) => {
  res.json({ data: await jobs.listJobs(getQuery(req)) });
});
export const get = asyncHandler(async (req, res) => {
  res.json({ data: jobs.toJobDto(await jobs.getJob(req.params.id)) });
});
export const pause = asyncHandler(async (req, res) => {
  res.json({ data: await jobs.pauseJob(req.params.id) });
});
export const resume = asyncHandler(async (req, res) => {
  res.json({ data: await jobs.resumeJob(req.params.id) });
});
export const cancel = asyncHandler(async (req, res) => {
  res.json({ data: await jobs.cancelJob(req.params.id) });
});
export const requeue = asyncHandler(async (req, res) => {
  res.json({ data: await jobs.requeueJob(req.params.id) });
});
export const listWorkers = asyncHandler(async (_req, res) => {
  res.json({ data: await workers.listWorkers() });
});

export const removeWorker = asyncHandler(async (req, res) => {
  await workers.deleteWorker(req.params.id);
  res.status(204).end();
});

// Agent
export const registerWorker = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await workers.registerWorker(req.body) });
});
export const nextJob = asyncHandler(async (req, res) => {
  const { timeoutSec, projectId } = getQuery<{ timeoutSec: number; projectId?: string }>(req);
  const signal = disconnectSignal(req);
  const result = await jobs.claimNextJob(req.params.id, timeoutSec, signal, projectId);
  if (!signal.aborted) res.json({ data: result });
});
export const checkpoint = asyncHandler(async (req, res) => {
  const { timeoutSec } = getQuery<{ timeoutSec: number }>(req);
  const signal = disconnectSignal(req);
  const result = await jobs.checkpoint(req.params.id, workerHeader(req), timeoutSec, signal);
  if (!signal.aborted) res.json({ data: result });
});
export const complete = asyncHandler(async (req, res) => {
  res.json({ data: await jobs.completeJob(req.params.id, workerHeader(req), req.body) });
});

export const heartbeat = asyncHandler(async (req, res) => {
  res.json({ data: await workers.heartbeat(req.params.id) });
});

export const prioritize = asyncHandler(async (req, res) => {
  res.json({ data: await jobs.prioritizeJob(req.params.id, req.body.priority) });
});
export const queue = asyncHandler(async (_req, res) => {
  res.json({ data: await jobs.getQueue() });
});
export const bindWorker = asyncHandler(async (req, res) => {
  res.json({ data: await workers.bindWorker(req.params.id, req.body.projectId) });
});
