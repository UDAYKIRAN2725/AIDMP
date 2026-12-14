import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, notFound } from '../lib/errors';
import { eventBus } from '../realtime/event-bus';
import type { CreateAgentInput, UpdateAgentInput } from '../validation/agent.validation';

const taskRef = { select: { id: true, number: true, title: true, status: true } } as const;

export const agentSummaryInclude = {
  project: { select: { id: true, name: true } },
  currentTask: taskRef,
  executions: { orderBy: { startedAt: 'desc' }, take: 1, select: { startedAt: true, finishedAt: true, durationMs: true } },
} satisfies Prisma.AgentInclude;

type AgentWithSummary = Prisma.AgentGetPayload<{ include: typeof agentSummaryInclude }>;

export function toAgentSummary(a: AgentWithSummary) {
  const last = a.executions[0];
  const running = last && !last.finishedAt;
  return {
    id: a.id,
    name: a.name,
    type: a.type,
    status: a.status,
    runtime: a.runtime,
    description: a.description,
    lastActivityAt: a.lastActivityAt,
    project: a.project,
    currentTask: a.currentTask,
    executionDurationMs: last ? (last.durationMs ?? (running ? Date.now() - last.startedAt.getTime() : null)) : null,
    currentExecutionStartedAt: running ? last.startedAt : null,
  };
}

export async function listAgents(params: { projectId?: string; status?: Prisma.AgentWhereInput['status']; type?: Prisma.AgentWhereInput['type'] }) {
  const agents = await prisma.agent.findMany({
    where: { projectId: params.projectId, status: params.status, type: params.type },
    include: agentSummaryInclude,
    orderBy: [{ status: 'asc' }, { name: 'asc' }],
  });
  return agents.map(toAgentSummary);
}

export async function getAgent(id: string) {
  const agent = await prisma.agent.findUnique({ where: { id }, include: agentSummaryInclude });
  if (!agent) throw notFound('Agent');
  const executions = await prisma.agentExecution.findMany({
    where: { agentId: id },
    orderBy: { startedAt: 'desc' },
    take: 50,
    include: { task: taskRef },
  });
  const counts = await prisma.agentExecution.groupBy({ by: ['status'], where: { agentId: id }, _count: { _all: true } });
  const count = (s: string) => counts.find((c) => c.status === s)?._count._all ?? 0;
  return {
    ...toAgentSummary(agent),
    executions: executions.map((e) => ({
      id: e.id,
      agentId: e.agentId,
      status: e.status,
      summary: e.summary,
      logs: e.logs,
      startedAt: e.startedAt,
      finishedAt: e.finishedAt,
      durationMs: e.durationMs ?? (e.finishedAt ? null : Date.now() - e.startedAt.getTime()),
      task: e.task,
    })),
    stats: { total: counts.reduce((n, c) => n + c._count._all, 0), completed: count('COMPLETED'), failed: count('FAILED') },
  };
}

async function assertRefs(projectId?: string | null, taskId?: string | null) {
  if (projectId && !(await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } }))) throw badRequest('Project does not exist');
  if (taskId && !(await prisma.task.findUnique({ where: { id: taskId }, select: { id: true } }))) throw badRequest('Task does not exist');
}

export async function createAgent(input: CreateAgentInput) {
  await assertRefs(input.projectId, input.currentTaskId);
  const agent = await prisma.agent.create({
    data: {
      name: input.name,
      type: input.type,
      status: input.status,
      runtime: input.runtime,
      description: input.description ?? null,
      projectId: input.projectId ?? null,
      currentTaskId: input.currentTaskId ?? null,
      lastActivityAt: new Date(),
    },
  });
  return getAgent(agent.id);
}

export async function updateAgent(id: string, input: UpdateAgentInput) {
  const existing = await prisma.agent.findUnique({ where: { id } });
  if (!existing) throw notFound('Agent');
  await assertRefs(input.projectId, input.currentTaskId);
  await prisma.agent.update({
    where: { id },
    data: { ...input, lastActivityAt: new Date() },
  });
  if (input.status && input.status !== existing.status) {
    eventBus.publish('agent.status_changed', { id, status: input.status }, existing.projectId ?? undefined);
  }
  return getAgent(id);
}

export async function deleteAgent(id: string) {
  const existing = await prisma.agent.findUnique({ where: { id } });
  if (!existing) throw notFound('Agent');
  await prisma.agent.delete({ where: { id } });
}
