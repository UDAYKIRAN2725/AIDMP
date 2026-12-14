import { z } from 'zod';
import { PRIORITIES, TASK_STATUSES } from '@aidmp/shared';
import { nullableDate, nullableText, nullableUuid, optionalText, optionalUuid } from './common';

const fields = {
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: nullableText(10000),
  acceptanceCriteria: nullableText(10000),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(PRIORITIES),
  assigneeId: nullableUuid,
  dueDate: nullableDate,
  dependsOnIds: z.array(z.string().uuid()).max(50),
};

export const createTaskSchema = z.object({
  projectId: z.string().uuid('projectId is required'),
  ...fields,
  status: fields.status.default('BACKLOG'),
  priority: fields.priority.default('MEDIUM'),
  dependsOnIds: fields.dependsOnIds.default([]),
});

export const updateTaskSchema = z.object(fields).partial();

export const listTasksQuery = z.object({
  projectId: optionalUuid,
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  assigneeId: optionalUuid,
  search: optionalText,
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
