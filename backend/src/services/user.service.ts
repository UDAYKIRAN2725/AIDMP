import { prisma } from '../lib/prisma';

export const DEMO_USER_EMAIL = 'alex.morgan@aidmp.dev';

let cached: { id: string; email: string; name: string; role: string; avatarUrl: string | null } | null = null;

/**
 * Authentication is out of scope for this phase: every request acts as the local default user.
 * The user is created on first use, so a fresh database (e.g. in Docker) works without seeding.
 * Replace this with a request-scoped user once auth is added.
 */
export async function getCurrentUser() {
  if (cached) return cached;
  const user = await prisma.user.upsert({
    where: { email: DEMO_USER_EMAIL },
    create: { email: DEMO_USER_EMAIL, name: 'Alex Morgan', role: 'ADMIN' },
    update: {},
  });
  cached = { id: user.id, email: user.email, name: user.name, role: user.role, avatarUrl: user.avatarUrl };
  return cached;
}
