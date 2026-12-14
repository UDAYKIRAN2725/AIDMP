import { z } from 'zod';
import { PRIORITIES, TASK_STATUSES } from '@aidmp/shared';
import { limitQuery, nullableDate, nullableText, nullableUuid, optionalUuid } from './common';

export const APPROVAL_TYPES = ['PLAN_APPROVAL', 'DECISION', 'QUESTION', 'ACCESS_REQUEST', 'PUSH_APPROVAL'] as const;
export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'ANSWERED', 'CANCELLED'] as const;

// ───────── Approvals ─────────

export const listApprovalsQuery = z.object({
  projectId: optionalUuid,
  status: z.enum(APPROVAL_STATUSES).optional(),
  limit: limitQuery,
});

export const createApprovalSchema = z.object({
  projectId: z.string().uuid(),
  taskId: nullableUuid,
  agentId: nullableUuid,
  type: z.enum(APPROVAL_TYPES),
  title: z.string().trim().min(1).max(200),
  description: nullableText(20000),
  options: z.array(z.string().trim().min(1).max(200)).max(10).nullable().optional(),
  payload: z.any().optional(),
});

export const respondApprovalSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'ANSWERED']),
  choice: nullableText(200),
  response: nullableText(10000),
});

export const cancelApprovalSchema = z.object({ reason: nullableText(1000) });

export const waitQuery = z.object({ timeoutSec: z.coerce.number().int().min(1).max(120).default(55) });

// ───────── Executions ─────────

export const startExecutionSchema = z.object({ taskId: nullableUuid, summary: nullableText(500) });

export const appendLogsSchema = z.object({
  lines: z
    .array(z.object({ level: z.enum(['info', 'warn', 'error']).default('info'), message: z.string().min(1).max(4000) }))
    .min(1)
    .max(200),
});

export const finishExecutionSchema = z.object({ status: z.enum(['COMPLETED', 'FAILED']), summary: nullableText(2000) });

// ───────── Bulk tasks ─────────

export const bulkTasksSchema = z.object({
  projectId: z.string().uuid(),
  actorName: z.string().trim().max(80).optional(),
  tasks: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(50),
        title: z.string().trim().min(1).max(200),
        description: nullableText(10000),
        acceptanceCriteria: nullableText(10000),
        status: z.enum(TASK_STATUSES).default('TODO'),
        priority: z.enum(PRIORITIES).default('MEDIUM'),
        assigneeId: nullableUuid,
        dueDate: nullableDate,
        dependsOnKeys: z.array(z.string().trim().min(1).max(50)).max(50).default([]),
        dependsOnIds: z.array(z.string().uuid()).max(50).default([]),
      }),
    )
    .min(1)
    .max(200),
});

// ───────── Git reporting ─────────

export const reportGitSchema = z
  .object({
    projectId: z.string().uuid(),
    taskId: nullableUuid,
    type: z.enum(['COMMIT', 'PULL_REQUEST', 'MERGE']),
    title: z.string().trim().min(1).max(300),
    branch: z.string().trim().min(1).max(200),
    baseBranch: nullableText(200),
    sha: nullableText(64),
    authorName: z.string().trim().min(1).max(100),
    prNumber: z.coerce.number().int().positive().nullable().optional(),
    prStatus: z.enum(['DRAFT', 'OPEN', 'MERGED', 'CLOSED']).nullable().optional(),
    mergeStatus: z.enum(['PENDING', 'CLEAN', 'CONFLICTS', 'MERGED']).nullable().optional(),
    additions: z.coerce.number().int().min(0).default(0),
    deletions: z.coerce.number().int().min(0).default(0),
    occurredAt: z.coerce.date().optional(),
  })
  .refine((v) => v.type !== 'COMMIT' || !!v.sha, { message: 'sha is required for commits', path: ['sha'] })
  .refine((v) => v.type !== 'PULL_REQUEST' || !!v.prNumber, { message: 'prNumber is required for pull requests', path: ['prNumber'] });

// ───────── Activity ─────────

export const createActivitySchema = z.object({
  actorType: z.enum(['USER', 'AGENT', 'SYSTEM']).default('AGENT'),
  actorName: z.string().trim().min(1).max(100),
  action: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(2000),
});
