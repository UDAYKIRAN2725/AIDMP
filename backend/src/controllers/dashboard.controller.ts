import { asyncHandler } from '../lib/async-handler';
import { getQuery } from '../middleware/validate';
import { getDashboardStats } from '../services/dashboard.service';
import { getNotifications, globalSearch } from '../services/search.service';
import { getCurrentUser } from '../services/user.service';

export const stats = asyncHandler(async (req, res) => {
  res.json({ data: await getDashboardStats(getQuery<{ projectId?: string }>(req).projectId) });
});
export const search = asyncHandler(async (req, res) => {
  res.json({ data: await globalSearch(getQuery<{ q: string }>(req).q) });
});
export const notifications = asyncHandler(async (_req, res) => {
  res.json({ data: await getNotifications() });
});
export const me = asyncHandler(async (_req, res) => {
  res.json({ data: await getCurrentUser() });
});
