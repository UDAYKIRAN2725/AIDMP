import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, notFound } from '../lib/errors';
import { eventBus } from '../realtime/event-bus';

const taskRef = { select: { id: true, number: true, title: true, status: true } } as const;
const projectRef = { select: { id: true, name: true } } as const;

// ───────── Test executions ─────────

export async function listTestExecutions(params: { projectId?: string; status?: Prisma.TestExecutionWhereInput['status']; limit?: number }) {
  return prisma.testExecution.findMany({
    where: { projectId: params.projectId, status: params.status },
    orderBy: { executedAt: 'desc' },
    take: params.limit ?? 50,
    include: { project: projectRef, task: taskRef },
  });
}

export async function getTestSummary(projectId?: string) {
  const agg = await prisma.testExecution.aggregate({
    where: { projectId, status: { not: 'RUNNING' } },
    _sum: { totalTests: true, passedTests: true, failedTests: true },
    _count: { _all: true },
  });
  const totalTests = agg._sum.totalTests ?? 0;
  const passedTests = agg._sum.passedTests ?? 0;
  const failedTests = agg._sum.failedTests ?? 0;
  return {
    totalTests,
    passedTests,
    failedTests,
    successRate: totalTests === 0 ? 0 : Math.round((passedTests / totalTests) * 1000) / 10,
    executions: agg._count._all,
  };
}

export async function createTestExecution(input: {
  projectId: string;
  taskId?: string | null;
  suiteName: string;
  status: Prisma.TestExecutionCreateInput['status'];
  totalTests: number;
  passedTests: number;
  failedTests: number;
  durationMs: number;
  commitSha?: string | null;
}) {
  if (!(await prisma.project.findUnique({ where: { id: input.projectId }, select: { id: true } }))) throw badRequest('Project does not exist');
  if (input.taskId && !(await prisma.task.findUnique({ where: { id: input.taskId }, select: { id: true } }))) throw badRequest('Task does not exist');
  const created = await prisma.testExecution.create({
    data: { ...input, taskId: input.taskId ?? null, commitSha: input.commitSha ?? null },
    include: { project: projectRef, task: taskRef },
  });
  eventBus.publish('test.executed', { id: created.id, status: created.status }, created.projectId);
  return created;
}

// ───────── Error logs ─────────

const errorInclude = { project: projectRef, task: taskRef, agent: { select: { id: true, name: true } } } satisfies Prisma.ErrorLogInclude;

export function listErrors(params: { projectId?: string; severity?: Prisma.ErrorLogWhereInput['severity']; resolved?: boolean; search?: string; limit?: number }) {
  return prisma.errorLog.findMany({
    where: {
      projectId: params.projectId,
      severity: params.severity,
      resolved: params.resolved,
      ...(params.search ? { message: { contains: params.search, mode: 'insensitive' } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: params.limit ?? 100,
    include: errorInclude,
  });
}

export async function getError(id: string) {
  const e = await prisma.errorLog.findUnique({ where: { id }, include: errorInclude });
  if (!e) throw notFound('Error log');
  return e;
}

export async function createError(input: {
  projectId: string;
  taskId?: string | null;
  agentId?: string | null;
  testExecutionId?: string | null;
  commitSha?: string | null;
  severity: Prisma.ErrorLogCreateInput['severity'];
  source: string;
  message: string;
  stackTrace?: string | null;
}) {
  if (!(await prisma.project.findUnique({ where: { id: input.projectId }, select: { id: true } }))) throw badRequest('Project does not exist');
  const created = await prisma.errorLog.create({
    data: {
      ...input,
      taskId: input.taskId ?? null,
      agentId: input.agentId ?? null,
      testExecutionId: input.testExecutionId ?? null,
      commitSha: input.commitSha ?? null,
      stackTrace: input.stackTrace ?? null,
    },
    include: errorInclude,
  });
  eventBus.publish('error.logged', { id: created.id, severity: created.severity }, created.projectId);
  return created;
}

export async function updateError(id: string, input: { severity?: Prisma.ErrorLogUpdateInput['severity']; resolved?: boolean }) {
  await getError(id);
  return prisma.errorLog.update({
    where: { id },
    data: {
      severity: input.severity,
      resolved: input.resolved,
      resolvedAt: input.resolved === undefined ? undefined : input.resolved ? new Date() : null,
    },
    include: errorInclude,
  });
}

export async function deleteError(id: string) {
  await getError(id);
  await prisma.errorLog.delete({ where: { id } });
}
