import { z } from 'zod';
import { PROJECT_KINDS, PROJECT_STATUSES } from '@aidmp/shared';
import { nullableDate, nullableText, optionalText } from './common';

const httpUrl = z.preprocess(
  (v) => (v === '' ? null : v),
  z
    .string()
    .trim()
    .max(500)
    .url('Must be a valid URL')
    .refine((u) => /^https?:\/\//i.test(u), 'Must start with http:// or https://')
    .nullable()
    .optional(),
);

const fields = {
  name: z.string().trim().min(1, 'Name is required').max(120),
  description: nullableText(5000),
  status: z.enum(PROJECT_STATUSES),
  kind: z.enum(PROJECT_KINDS),
  gitRepoUrl: httpUrl,
  startDate: nullableDate,
  expectedEndDate: nullableDate,
};

type DateFields = { startDate?: Date | null; expectedEndDate?: Date | null };
const datesOrdered = (v: DateFields) => !v.startDate || !v.expectedEndDate || v.expectedEndDate >= v.startDate;
const datesMessage = { message: 'Expected completion date must be on or after the start date', path: ['expectedEndDate'] };

export const createProjectSchema = z
  .object({ ...fields, status: fields.status.default('PLANNING'), kind: fields.kind.default('NEW_PRODUCT') })
  .refine((v) => datesOrdered(v as DateFields), datesMessage)
  .refine((v) => v.kind !== 'EXISTING' || !!v.gitRepoUrl, { message: 'An existing codebase needs its Git repository URL', path: ['gitRepoUrl'] });

export const updateProjectSchema = z
  .object({
    name: fields.name.optional(),
    description: fields.description,
    status: fields.status.optional(),
    kind: fields.kind.optional(),
    gitRepoUrl: fields.gitRepoUrl,
    startDate: fields.startDate,
    expectedEndDate: fields.expectedEndDate,
  })
  .refine((v) => datesOrdered(v as DateFields), datesMessage);

export const listProjectsQuery = z.object({
  status: z.enum(PROJECT_STATUSES).optional(),
  search: optionalText,
});

export interface CreateProjectInput {
  name: string;
  description?: string | null;
  status: (typeof PROJECT_STATUSES)[number];
  kind: (typeof PROJECT_KINDS)[number];
  gitRepoUrl?: string | null;
  startDate?: Date | null;
  expectedEndDate?: Date | null;
}
export type UpdateProjectInput = Partial<CreateProjectInput>;
