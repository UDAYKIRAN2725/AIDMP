import { z } from 'zod';

export const idParams = z.object({ id: z.string().uuid('Invalid id') });

/** '' -> null (so forms can clear a value); undefined stays undefined. */
export const nullableText = (max: number) =>
  z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(max).nullable().optional());

/** Accepts ISO date strings, '' / null (clears), or undefined (untouched). */
export const nullableDate = z.preprocess(
  (v) => (v === '' ? null : v),
  z.union([z.null(), z.coerce.date()]).optional(),
);

export const nullableUuid = z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional());

export const optionalUuid = z.preprocess((v) => (v === '' ? undefined : v), z.string().uuid().optional());

export const optionalText = z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().optional());

export const booleanQuery = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean().optional());

export const limitQuery = z.coerce.number().int().min(1).max(200).optional();
