import type { RequestHandler } from 'express';
import { logger } from '../lib/logger';
import { touchWorker } from '../services/worker.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Any request carrying `X-AIDMP-Worker: <workerId>` counts as a heartbeat for that worker. Never blocks the request. */
export const workerHeartbeat: RequestHandler = (req, _res, next) => {
  const id = req.header('x-aidmp-worker');
  if (id && UUID.test(id)) touchWorker(id).catch((err) => logger.debug({ err }, 'worker heartbeat failed'));
  next();
};
