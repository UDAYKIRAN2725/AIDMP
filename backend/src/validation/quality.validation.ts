import { z } from 'zod';
import { SEVERITIES, TEST_STATUSES } from '@aidmp/shared';
import { booleanQuery, limitQuery, nullableText, nullableUuid, optionalText, optionalUuid } from './common';

export const projectScopedQuery = z.object({ projectId: optionalUuid, limit: limitQuery });

export const listTestsQuery = z.object({
  projectId: optionalUuid,
  status: z.enum(TEST_STATUSES).optional(),
  limit: limitQuery,
});

export const createTestSchema = z
  .object({
    projectId: z.string().uuid(),
    taskId: nullableUuid,
    suiteName: z.string().trim().min(1).max(150),
    status: z.enum(TEST_STATUSES),
    totalTests: z.coerce.number().int().min(0),
    passedTests: z.coerce.number().int().min(0),
    failedTests: z.coerce.number().int().min(0),
    durationMs: z.coerce.number().int().min(0).default(0),
    commitSha: nullableText(64),
  })
  .refine((v) => v.passedTests + v.failedTests <= v.totalTests, {
    message: 'passedTests + failedTests cannot exceed totalTests',
    path: ['totalTests'],
  });

export const listErrorsQuery = z.object({
  projectId: optionalUuid,
  severity: z.enum(SEVERITIES).optional(),
  resolved: booleanQuery,
  search: optionalText,
  limit: limitQuery,
});

export const createErrorSchema = z.object({
  projectId: z.string().uuid(),
  taskId: nullableUuid,
  agentId: nullableUuid,
  testExecutionId: nullableUuid,
  commitSha: nullableText(64),
  severity: z.enum(SEVERITIES).default('MEDIUM'),
  source: z.string().trim().min(1).max(50).default('test'),
  message: z.string().trim().min(1).max(2000),
  stackTrace: nullableText(20000),
});

export const updateErrorSchema = z.object({
  severity: z.enum(SEVERITIES).optional(),
  resolved: z.boolean().optional(),
});

export const searchQuery = z.object({ q: z.string().trim().min(1).max(100) });
