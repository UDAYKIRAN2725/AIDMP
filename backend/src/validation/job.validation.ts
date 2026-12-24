import { z } from 'zod';
import { limitQuery, nullableText, optionalUuid } from './common';

export const JOB_STATUSES = ['QUEUED', 'RUNNING', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED'] as const;

export const JOB_TYPES = ['BUILD_PROJECT', 'ANALYZE_REPO', 'FEATURE', 'BUGFIX'] as const;

export const createJobSchema = z.object({
  type: z.enum(JOB_TYPES).default('BUILD_PROJECT'),
  /** Short title of a feature or bugfix. */
  title: nullableText(150),
  /** Extra guidance for a build or analysis, or the full description of a feature or bug. */
  instructions: nullableText(5000),
  priority: z.enum(['NORMAL', 'HIGH']).optional(),
});

export const prioritySchema = z.object({ priority: z.enum(['NORMAL', 'HIGH']) });

export const listJobsQuery = z.object({ projectId: optionalUuid, status: z.enum(JOB_STATUSES).optional(), limit: limitQuery });

export const registerWorkerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  workspacePath: z.string().trim().max(500).default(''),
  kind: z.string().trim().min(1).max(30).default('kiro-ide'),
  /** How often the session pings AIDMP on its own. Lets AIDMP tell a dead session from a busy one. */
  heartbeatSec: z.coerce.number().int().min(1).max(300).optional(),
  /** Pin the session to one project. Omit to keep an existing pin, null to remove it. */
  projectId: z.string().uuid().nullable().optional(),
});

export const bindWorkerSchema = z.object({ projectId: z.string().uuid().nullable() });

/** Long-poll waits stay under 55 s so one MCP tool call never runs long. */
export const nextJobQuery = z.object({
  timeoutSec: z.coerce.number().int().min(1).max(55).default(50),
  /** Only take jobs for this project. Lets a session that works in one project's folder ignore the others. */
  projectId: optionalUuid,
});
export const checkpointQuery = z.object({ timeoutSec: z.coerce.number().int().min(1).max(55).default(30) });

export const completeJobSchema = z.object({
  status: z.enum(['COMPLETED', 'FAILED', 'CANCELLED']),
  summary: nullableText(4000),
  /** Pull request (or branch compare) link for FEATURE and BUGFIX jobs. */
  prUrl: z.preprocess(
    (v) => (v === '' ? null : v),
    z.string().trim().url().max(500).refine((u) => /^https?:\/\//i.test(u), 'Must start with http:// or https://').nullable().optional(),
  ),
});
