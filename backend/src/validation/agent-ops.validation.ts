import { z } from 'zod';
import { AUTONOMY_LEVELS, PRIORITIES, TASK_STATUSES } from '@aidmp/shared';
import { limitQuery, nullableDate, nullableText, nullableUuid, optionalUuid } from './common';

export const APPROVAL_TYPES = ['PLAN_APPROVAL', 'DECISION', 'QUESTION', 'ACCESS_REQUEST', 'PUSH_APPROVAL'] as const;
export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'ANSWERED', 'CANCELLED'] as const;

// ───────── Plans (structured PLAN_APPROVAL payload) ─────────

export const planTaskSchema = z.object({
  key: z.string().trim().min(1).max(50),
  title: z.string().trim().min(1, 'Every task needs a title').max(200),
  description: nullableText(10000),
  acceptanceCriteria: nullableText(10000),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  assigneeId: nullableUuid,
  dependsOnKeys: z.array(z.string().trim().min(1).max(50)).max(50).default([]),
});

/** A proposed plan. createdTasks is written by AIDMP after approval, never accepted from clients. */
export const planPayloadSchema = z.object({ tasks: z.array(planTaskSchema).max(200) });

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
})
  .superRefine((v, ctx) => {
    if (v.type === 'PLAN_APPROVAL' && v.payload !== undefined && v.payload !== null) {
      const r = planPayloadSchema.safeParse(v.payload);
      if (!r.success) for (const i of r.error.issues) ctx.addIssue({ code: 'custom', path: ['payload', ...i.path], message: i.message });
    }
  });

export const respondApprovalSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'ANSWERED']),
  choice: nullableText(200),
  response: nullableText(10000),
  /** An edited plan. Only used when approving a PLAN_APPROVAL. */
  payload: z.any().optional(),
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

// --------- Project profile ---------

export const saveProfileSchema = z.object({
  summary: z.string().trim().min(1, 'A summary is required').max(8000),
  techStack: nullableText(4000),
  structure: nullableText(8000),
  conventions: nullableText(8000),
  buildCommand: nullableText(500),
  testCommand: nullableText(500),
  runCommand: nullableText(500),
  defaultBranch: nullableText(200),
  /** The analysis job that produced this profile (agent only). */
  jobId: nullableUuid,
});

// ───────── Project settings ─────────

/** A safe git ref prefix such as "feature" or "team/feature". */
const branchPrefix = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(30)
  .regex(/^[a-z0-9]+([._-][a-z0-9]+)*(\/[a-z0-9]+([._-][a-z0-9]+)*)*$/, 'Use lowercase letters, numbers, dots, dashes and slashes, for example "feature" or "team/feature"');

const baseBranch = z.preprocess(
  (v) => (v === '' ? null : v),
  z
    .string()
    .trim()
    .max(100)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, 'Not a valid branch name')
    .refine((v) => !v.includes('..') && !v.endsWith('/') && !v.endsWith('.lock'), 'Not a valid branch name')
    .nullable()
    .optional(),
);

export const saveSettingsSchema = z.object({
  autonomy: z.enum(AUTONOMY_LEVELS).optional(),
  maxFixAttempts: z.coerce.number().int().min(1, 'At least 1').max(5, 'At most 5').optional(),
  featureBranchPrefix: branchPrefix.optional(),
  bugfixBranchPrefix: branchPrefix.optional(),
  baseBranch,
  /** Minutes before a running job is paused automatically. null or empty clears the limit. */
  maxRunMinutes: z.preprocess((v) => (v === '' ? null : v), z.union([z.null(), z.coerce.number().int().min(1, 'At least 1 minute').max(1440, 'At most 24 hours')]).optional()),
  guidelines: nullableText(5000),
});

// ───────── Notes ─────────

export const createNoteSchema = z.object({ taskId: nullableUuid, body: z.string().trim().min(1, 'Write a note first').max(4000) });
export const agentNoteSchema = createNoteSchema.extend({ actorName: z.string().trim().max(80).optional() });
export const listNotesQuery = z.object({ taskId: optionalUuid, limit: limitQuery });
export const activitiesQuery = z.object({ limit: limitQuery });
