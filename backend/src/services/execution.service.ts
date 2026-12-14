import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, notFound } from '../lib/errors';
import { eventBus } from '../realtime/event-bus';
import { logActivity } from './activity.service';

type Level = 'info' | 'warn' | 'error';
interface LogLineInput {
  level?: Level;
  message: string;
}

const MAX_LOG_LINES = 2000;
const taskRef = { select: { id: true, number: true, title: true, status: true } } as const;

const line = (l: LogLineInput) => ({ ts: new Date().toISOString(), level: l.level ?? 'info', message: l.message });

/** Agent starts working on a task: opens an execution, marks the agent WORKING on that task. */
export async function startExecution(agentId: string, input: { taskId?: string | null; summary?: string | null }) {
  const agent = await prisma.agent.findUnique({ where: { id: agentId } });
  if (!agent) throw notFound('Agent');
  const task = input.taskId ? await prisma.task.findUnique({ where: { id: input.taskId }, select: { id: true, number: true, title: true, projectId: true } }) : null;
  if (input.taskId && !task) throw badRequest('Task does not exist');

  const execution = await prisma.$transaction(async (tx) => {
    // Close any execution this agent left open (e.g. a crashed session).
    await tx.agentExecution.updateMany({
      where: { agentId, finishedAt: null },
      data: { status: 'FAILED', finishedAt: new Date(), summary: 'Superseded by a new execution' },
    });
    const e = await tx.agentExecution.create({
      data: {
        agentId,
        taskId: task?.id ?? null,
        status: 'WORKING',
        summary: input.summary ?? (task ? `Working on #${task.number} ${task.title}` : 'Working'),
        logs: [line({ message: task ? `Started task #${task.number} "${task.title}"` : 'Execution started' })],
      },
      include: { task: taskRef },
    });
    await tx.agent.update({
      where: { id: agentId },
      data: { status: 'WORKING', currentTaskId: task?.id ?? null, lastActivityAt: new Date(), ...(task ? { projectId: task.projectId } : {}) },
    });
    return e;
  });

  const projectId = task?.projectId ?? agent.projectId;
  if (projectId) {
    await logActivity({ projectId, actorType: 'AGENT', actorName: agent.name, action: 'execution.started', message: execution.summary ?? 'Execution started', metadata: { executionId: execution.id } });
  }
  eventBus.publish('agent.execution_started', { agentId, executionId: execution.id }, projectId ?? undefined);
  return execution;
}

export async function appendLogs(executionId: string, lines: LogLineInput[]) {
  const e = await prisma.agentExecution.findUnique({ where: { id: executionId }, select: { id: true, agentId: true, logs: true, finishedAt: true } });
  if (!e) throw notFound('Execution');
  if (e.finishedAt) throw conflict('Execution already finished');
  const existing = Array.isArray(e.logs) ? (e.logs as Prisma.JsonArray) : [];
  const merged = [...existing, ...lines.map(line)].slice(-MAX_LOG_LINES);
  await prisma.$transaction([
    prisma.agentExecution.update({ where: { id: executionId }, data: { logs: merged } }),
    prisma.agent.update({ where: { id: e.agentId }, data: { lastActivityAt: new Date() } }),
  ]);
  eventBus.publish('agent.log', { executionId, count: lines.length });
  return { appended: lines.length, total: merged.length };
}

export async function finishExecution(executionId: string, input: { status: 'COMPLETED' | 'FAILED'; summary?: string | null }) {
  const e = await prisma.agentExecution.findUnique({ where: { id: executionId }, include: { agent: true, task: { select: { projectId: true } } } });
  if (!e) throw notFound('Execution');
  if (e.finishedAt) throw conflict('Execution already finished');
  const finishedAt = new Date();
  const existing = Array.isArray(e.logs) ? (e.logs as Prisma.JsonArray) : [];
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.agentExecution.update({
      where: { id: executionId },
      data: {
        status: input.status,
        summary: input.summary ?? e.summary,
        finishedAt,
        durationMs: finishedAt.getTime() - e.startedAt.getTime(),
        logs: [...existing, line({ level: input.status === 'FAILED' ? 'error' : 'info', message: input.summary ?? `Execution ${input.status.toLowerCase()}` })],
      },
      include: { task: taskRef },
    });
    await tx.agent.update({ where: { id: e.agentId }, data: { status: input.status === 'FAILED' ? 'FAILED' : 'IDLE', currentTaskId: null, lastActivityAt: finishedAt } });
    return u;
  });

  const projectId = e.task?.projectId ?? e.agent.projectId;
  if (projectId) {
    await logActivity({
      projectId,
      actorType: 'AGENT',
      actorName: e.agent.name,
      action: input.status === 'FAILED' ? 'execution.failed' : 'execution.completed',
      message: input.summary ?? `Execution ${input.status.toLowerCase()}`,
      metadata: { executionId },
    });
  }
  eventBus.publish('agent.execution_finished', { agentId: e.agentId, executionId, status: input.status }, projectId ?? undefined);
  return updated;
}
