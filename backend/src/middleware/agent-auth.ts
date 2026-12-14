import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { AppError } from '../lib/errors';

/**
 * Protects agent-only endpoints (raising approvals, reporting executions, commits, bulk task creation).
 * If AGENT_API_TOKEN is unset (plain local dev) the check is skipped.
 * UI endpoints are unauthenticated in this phase (single local user).
 */
export const requireAgentToken: RequestHandler = (req, _res, next) => {
  const expected = env.AGENT_API_TOKEN;
  if (!expected) return next();
  const header = req.headers.authorization ?? '';
  const provided = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return next(new AppError(401, 'Missing or invalid agent API token', 'UNAUTHORIZED'));
  }
  next();
};
