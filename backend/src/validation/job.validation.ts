import { z } from 'zod';
import { limitQuery, nullableText, optionalUuid } from './common';

export const JOB_STATUSES = ['QUEUED', 'RUNNING', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED'] as const;

export const createJobSchema = z.object({
  type: z.enum(['BUILD_PROJECT']).default('BUILD_PROJECT'),
  instructions: nullableText(5000),
});

export const listJobsQuery = z.object({ projectId: optionalUuid, status: z.enum(JOB_STATUSES).optional(), limit: limitQuery });

export const registerWorkerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  workspacePath: z.string().trim().max(500).default(''),
  kind: z.string().trim().min(1).max(30).default('kiro-ide'),
});

/** Long-poll waits stay under 55 s so one MCP tool call never runs long. */
export const nextJobQuery = z.object({ timeoutSec: z.coerce.number().int().min(1).max(55).default(50) });
export const checkpointQuery = z.object({ timeoutSec: z.coerce.number().int().min(1).max(55).default(30) });

export const completeJobSchema = z.object({
  status: z.enum(['COMPLETED', 'FAILED', 'CANCELLED']),
  summary: nullableText(4000),
});
