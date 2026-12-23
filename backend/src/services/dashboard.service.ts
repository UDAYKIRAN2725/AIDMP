import { TASK_STATUSES, type TaskStatus } from '@aidmp/shared';
import { prisma } from '../lib/prisma';
import { listAgents } from './agent.service';
import { listActivities } from './activity.service';
import { getOverview } from './git.service';
import { getTestSummary, listErrors, listTestExecutions } from './quality.service';

export async function getDashboardStats(projectId?: string) {
  const projectWhere = projectId ? { id: projectId } : {};
  const taskWhere = projectId ? { projectId } : {};

  const [projects, taskGroups, activeAgents, testSummary, pendingApprovals] = await Promise.all([
    prisma.project.findMany({ where: projectWhere, select: { id: true, name: true, status: true }, orderBy: { updatedAt: 'desc' } }),
    prisma.task.groupBy({ by: ['projectId', 'status'], where: taskWhere, _count: { _all: true } }),
    prisma.agent.count({ where: { projectId, status: 'WORKING' } }),
    getTestSummary(projectId),
    prisma.approvalRequest.count({ where: { status: 'PENDING', projectId } }),
  ]);

  const taskStatusBreakdown = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
  const perProject = new Map<string, { done: number; total: number }>();
  for (const g of taskGroups) {
    taskStatusBreakdown[g.status] += g._count._all;
    if (g.status === 'SKIPPED') continue; // not part of a project's progress
    const cur = perProject.get(g.projectId) ?? { done: 0, total: 0 };
    cur.total += g._count._all;
    if (g.status === 'DONE') cur.done += g._count._all;
    perProject.set(g.projectId, cur);
  }
  const totalTasks = Object.values(taskStatusBreakdown).reduce((a, b) => a + b, 0);

  const [recentActivities, git, agents, recentErrors, testRuns] = await Promise.all([
    listActivities({ projectId, limit: 8 }),
    getOverview({ projectId }),
    listAgents({ projectId }),
    listErrors({ projectId, resolved: false, limit: 6 }),
    listTestExecutions({ projectId, status: 'FAILED', limit: 5 }),
  ]);

  return {
    totals: {
      projects: projects.length,
      activeProjects: projects.filter((p) => p.status === 'IN_PROGRESS' || p.status === 'TESTING').length,
      completedProjects: projects.filter((p) => p.status === 'COMPLETED').length,
      tasks: totalTasks,
      tasksInProgress: taskStatusBreakdown.IN_PROGRESS,
      failedTasks: taskStatusBreakdown.FAILED,
      activeAgents,
      testSuccessRate: testSummary.successRate,
      pendingApprovals,
    },
    projectProgress: projects.map((p) => {
      const c = perProject.get(p.id) ?? { done: 0, total: 0 };
      return { id: p.id, name: p.name, status: p.status, done: c.done, total: c.total, progress: c.total ? Math.round((c.done / c.total) * 100) : 0 };
    }),
    taskStatusBreakdown,
    recentActivities,
    recentCommits: git.commits.slice(0, 6),
    agents,
    recentErrors,
    failedTests: testRuns,
  };
}
