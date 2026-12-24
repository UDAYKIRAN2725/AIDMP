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

  // ───────── Reliability ─────────
  /** A worker that only pings when it calls a tool (older plugins) counts as offline after this long. */
  WORKER_ONLINE_WINDOW_SEC: z.coerce.number().int().positive().default(180),
  /** A worker that sends heartbeats counts as offline after 3 missed beats, but never sooner than this. */
  WORKER_MIN_WINDOW_SEC: z.coerce.number().int().positive().default(60),
  /** How long a worker stays offline before AIDMP recovers its job. */
  RECOVERY_GRACE_SEC: z.coerce.number().int().min(0).default(120),
  /** How often the recovery check runs. 0 turns automatic recovery off. */
  REAPER_INTERVAL_SEC: z.coerce.number().int().min(0).default(30),
  /** After this many pickups a job whose session keeps getting lost is failed instead of requeued. */
  MAX_JOB_ATTEMPTS: z.coerce.number().int().min(1).default(3),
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
