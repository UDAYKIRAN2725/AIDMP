import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';

export const DEMO_USER_EMAIL = 'alex.morgan@aidmp.dev';

let cached: { id: string; email: string; name: string; role: string; avatarUrl: string | null } | null = null;

/**
 * Authentication is out of scope for this phase: every request acts as the seeded demo user.
 * Replace this with a request-scoped user once auth is added.
 */
export async function getCurrentUser() {
  if (cached) return cached;
  const user = await prisma.user.findUnique({ where: { email: DEMO_USER_EMAIL } });
  if (!user) throw new AppError(500, 'Demo user not found. Run `npm run db:seed`.', 'NOT_SEEDED');
  cached = { id: user.id, email: user.email, name: user.name, role: user.role, avatarUrl: user.avatarUrl };
  return cached;
}
