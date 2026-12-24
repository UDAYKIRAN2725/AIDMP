import { prisma } from '../lib/prisma';

export async function globalSearch(q: string) {
  const contains = { contains: q, mode: 'insensitive' as const };
  const [projects, tasks, agents] = await Promise.all([
    prisma.project.findMany({ where: { OR: [{ name: contains }, { description: contains }] }, select: { id: true, name: true, status: true }, take: 5 }),
    prisma.task.findMany({ where: { OR: [{ title: contains }, { description: contains }] }, select: { id: true, number: true, title: true, projectId: true, status: true }, take: 8 }),
    prisma.agent.findMany({ where: { name: contains }, select: { id: true, name: true, type: true }, take: 5 }),
  ]);
  return { projects, tasks, agents };
}

/** Notifications are derived from current state (unresolved serious errors, failed agents/tasks). */
export async function getNotifications() {
  const failedJobs = await prisma.job.findMany({ where: { status: 'FAILED', finishedAt: { gt: new Date(Date.now() - 24 * 3600_000) } }, orderBy: { finishedAt: 'desc' }, take: 5, include: { project: { select: { id: true, name: true } } } });
  const [approvals, errors, agents, tasks] = await Promise.all([
    prisma.approvalRequest.findMany({ where: { status: 'PENDING' }, orderBy: { createdAt: 'desc' }, take: 10, include: { project: { select: { name: true } } } }),
    prisma.errorLog.findMany({ where: { resolved: false, severity: { in: ['HIGH', 'CRITICAL'] } }, orderBy: { createdAt: 'desc' }, take: 5, include: { project: { select: { name: true } } } }),
    prisma.agent.findMany({ where: { status: 'FAILED' }, orderBy: { lastActivityAt: 'desc' }, take: 3 }),
    prisma.task.findMany({ where: { status: 'FAILED' }, orderBy: { updatedAt: 'desc' }, take: 3, include: { project: { select: { name: true } } } }),
  ]);
  const items = [
    ...failedJobs.map((j) => ({ id: `j-${j.id}`, kind: 'job' as const, title: `Job failed: ${j.title ?? j.type.toLowerCase().replace('_', ' ')}`.slice(0, 90), detail: `HIGH · ${j.project.name}`, severity: 'HIGH' as const, createdAt: j.finishedAt ?? j.updatedAt, link: `/projects/${j.project.id}` })),
    ...approvals.map((a) => ({ id: `ap-${a.id}`, kind: 'approval' as const, title: `Needs your input: ${a.title}`.slice(0, 90), detail: a.project.name, severity: 'HIGH' as const, createdAt: a.createdAt, link: `/inbox?id=${a.id}` })),
    ...errors.map((e) => ({ id: `e-${e.id}`, kind: 'error' as const, title: e.message.slice(0, 90), detail: `${e.severity} · ${e.project.name}`, severity: e.severity, createdAt: e.createdAt, link: '/testing' })),
    ...agents.map((a) => ({ id: `a-${a.id}`, kind: 'agent' as const, title: `Agent ${a.name} failed`, detail: 'Execution failed', severity: 'HIGH' as const, createdAt: a.lastActivityAt ?? a.updatedAt, link: `/agents/${a.id}` })),
    ...tasks.map((t) => ({ id: `t-${t.id}`, kind: 'task' as const, title: `Task #${t.number} failed: ${t.title}`.slice(0, 90), detail: t.project.name, severity: 'MEDIUM' as const, createdAt: t.updatedAt, link: '/tasks' })),
  ];
  return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
