import { z } from 'zod';
import { AGENT_STATUSES, AGENT_TYPES } from '@aidmp/shared';
import { nullableText, nullableUuid, optionalUuid } from './common';

const fields = {
  name: z.string().trim().min(1).max(80),
  type: z.enum(AGENT_TYPES),
  status: z.enum(AGENT_STATUSES),
  runtime: z.string().trim().min(1).max(50),
  description: nullableText(1000),
  projectId: nullableUuid,
  currentTaskId: nullableUuid,
};

export const createAgentSchema = z.object({
  ...fields,
  status: fields.status.default('IDLE'),
  runtime: fields.runtime.default('mock'),
});
export const updateAgentSchema = z.object(fields).partial();

export const listAgentsQuery = z.object({
  projectId: optionalUuid,
  status: z.enum(AGENT_STATUSES).optional(),
  type: z.enum(AGENT_TYPES).optional(),
});

export type CreateAgentInput = z.infer<typeof createAgentSchema>;
export type UpdateAgentInput = z.infer<typeof updateAgentSchema>;
