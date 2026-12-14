import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

export const ROOT_DIR = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  WORKSPACES_DIR: z.string().default('./workspaces'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(20),
  /** When set, agent-only endpoints require `Authorization: Bearer <token>`. */
  AGENT_API_TOKEN: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === 'production',
  workspacesDir: path.resolve(ROOT_DIR, parsed.data.WORKSPACES_DIR),
  corsOrigins: parsed.data.CORS_ORIGIN.split(',').map((s) => s.trim()),
};
