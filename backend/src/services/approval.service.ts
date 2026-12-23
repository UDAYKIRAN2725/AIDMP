import type { ApprovalStatus, ApprovalType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, notFound } from '../lib/errors';
import { eventBus } from '../realtime/event-bus';
import { z } from 'zod';
import { planPayloadSchema } from '../validation/agent-ops.validation';
import { logActivity } from './activity.service';
import { createTasksBulk } from './task.service';
import { getCurrentUser } from './user.service';

const include = {
  project: { select: { id: true, name: true } },
  task: { select: { id: true, number: true, title: true, status: true } },
  agent: { select: { id: true, name: true, type: true } },
} satisfies Prisma.ApprovalRequestInclude;

export function listApprovals(params: { projectId?: string; status?: ApprovalStatus; limit?: number }) {
  return prisma.approvalRequest.findMany({
    where: { projectId: params.projectId, status: params.status },
    orderBy: [{ createdAt: 'desc' }],
    take: params.limit ?? 100,
    include,
  });
}

export async function getApproval(id: string) {
  const a = await prisma.approvalRequest.findUnique({ where: { id }, include });
  if (!a) throw notFound('Approval request');
  return a;
}

export function countPending(projectId?: string) {
  return prisma.approvalRequest.count({ where: { status: 'PENDING', projectId } });
}

export async function createApproval(input: {
  projectId: string;
  taskId?: string | null;
  agentId?: string | null;
  type: ApprovalType;
  title: string;
  description?: string | null;
  options?: string[] | null;
  payload?: Prisma.InputJsonValue | null;
}) {
  const project = await prisma.project.findUnique({ where: { id: input.projectId }, select: { id: true } });
  if (!project) throw badRequest('Project does not exist');
  if (input.taskId && !(await prisma.task.findFirst({ where: { id: input.taskId, projectId: input.projectId }, select: { id: true } }))) {
    throw badRequest('Task does not exist in this project');
  }
  if (input.agentId && !(await prisma.agent.findUnique({ where: { id: input.agentId }, select: { id: true } }))) {
    throw badRequest('Agent does not exist');
  }

  const created = await prisma.approvalRequest.create({
    data: {
      projectId: input.projectId,
      taskId: input.taskId ?? null,
      agentId: input.agentId ?? null,
      type: input.type,
      title: input.title,
      description: input.description ?? null,
      options: input.options ?? undefined,
      payload: input.payload ?? undefined,
    },
    include,
  });
  if (created.agentId) {
    await prisma.agent.update({ where: { id: created.agentId }, data: { status: 'WAITING', lastActivityAt: new Date() } });
  }
  await logActivity({
    projectId: created.projectId,
    actorType: 'AGENT',
    actorName: created.agent?.name ?? 'Agent',
    action: 'approval.requested',
    message: `Requested ${created.type.replace('_', ' ').toLowerCase()}: ${created.title}`,
    metadata: { approvalId: created.id },
  });
  eventBus.publish('approval.created', { id: created.id }, created.projectId);
  return created;
}

type Plan = z.infer<typeof planPayloadSchema>;

/**
 * Records the user's answer. For an approved PLAN_APPROVAL with a structured plan, AIDMP creates the tasks itself,
 * from the plan the user approved (including their edits), so the agent can't build something different.
 */
export async function respondToApproval(
  id: string,
  input: { status: 'APPROVED' | 'REJECTED' | 'ANSWERED'; choice?: string | null; response?: string | null; payload?: unknown },
) {
  const existing = await getApproval(id);
  if (existing.status !== 'PENDING') throw conflict(`Request is already ${existing.status.toLowerCase()}`);

  const options = Array.isArray(existing.options) ? (existing.options as string[]) : null;
  if (input.choice && options && !options.includes(input.choice)) throw badRequest('Choice must be one of the offered options');
  if (input.status === 'ANSWERED' && !input.choice && !input.response?.trim()) throw badRequest('An answer requires a choice or a response');

  let plan: Plan | null = null;
  if (existing.type === 'PLAN_APPROVAL' && input.status === 'APPROVED') {
    const parsed = planPayloadSchema.safeParse(input.payload ?? existing.payload);
    if (parsed.success) {
      plan = parsed.data;
      if (plan.tasks.length === 0) throw badRequest('The plan has no tasks. Add at least one task, or reject the plan.');
    } else if (input.payload !== undefined) {
      throw badRequest(`The edited plan is not valid: ${parsed.error.issues[0]?.message ?? 'unknown problem'}`);
    }
    // A plan without structured tasks (free text only) is approved as is; the agent creates the tasks itself.
  }

  const user = await getCurrentUser();
  // Conditional update guards against two responders racing.
  const { count } = await prisma.approvalRequest.updateMany({
    where: { id, status: 'PENDING' },
    data: {
      status: input.status,
      choice: input.choice ?? null,
      response: input.response ?? null,
      respondedBy: user.name,
      respondedAt: new Date(),
      ...(plan ? { payload: plan as Prisma.InputJsonValue } : {}),
    },
  });
  if (count === 0) throw conflict('Request was already handled');

  let createdTasks: { key: string; id: string; number: number }[] | null = null;
  if (plan) {
    try {
      const created = await createTasksBulk(
        existing.projectId,
        plan.tasks.map((t) => ({
          key: t.key,
          title: t.title,
          description: t.description ?? null,
          acceptanceCriteria: t.acceptanceCriteria ?? null,
          status: 'TODO' as const,
          priority: t.priority,
          assigneeId: t.assigneeId ?? null,
          dueDate: null,
          dependsOnKeys: t.dependsOnKeys,
          dependsOnIds: [],
        })),
        existing.agent?.name ?? 'Agent',
      );
      createdTasks = created.map((t) => ({ key: t.key, id: t.id, number: t.number }));
      await prisma.approvalRequest.update({ where: { id }, data: { payload: { ...plan, createdTasks } as Prisma.InputJsonValue } });
    } catch (err) {
      // The plan is invalid (for example a dependency cycle): put the request back so the user can fix the plan.
      await prisma.approvalRequest.updateMany({
        where: { id, status: input.status },
        data: { status: 'PENDING', choice: null, response: null, respondedBy: null, respondedAt: null },
      });
      throw err;
    }
  }

  const updated = await getApproval(id);
  await logActivity({
    projectId: updated.projectId,
    actorName: user.name,
    action: 'approval.responded',
    message: `${input.status === 'ANSWERED' ? 'Answered' : input.status === 'APPROVED' ? 'Approved' : 'Rejected'}: ${updated.title}${input.choice ? ` → ${input.choice}` : ''}${createdTasks ? ` (${createdTasks.length} tasks created)` : ''}`,
    metadata: { approvalId: id },
  });
  eventBus.publish('approval.updated', { id, status: updated.status }, updated.projectId);
  return updated;
}

export async function cancelApproval(id: string, reason?: string | null) {
  const existing = await getApproval(id);
  if (existing.status !== 'PENDING') throw conflict(`Request is already ${existing.status.toLowerCase()}`);
  await prisma.approvalRequest.update({ where: { id }, data: { status: 'CANCELLED', response: reason ?? null, respondedAt: new Date() } });
  eventBus.publish('approval.updated', { id, status: 'CANCELLED' }, existing.projectId);
  return getApproval(id);
}

/**
 * Long-poll: resolves as soon as the request leaves PENDING, or after `timeoutSec` with the current (pending) state.
 * Agents call this repeatedly, which keeps each MCP tool call short while a human decides in the UI.
 */
export async function waitForApproval(id: string, timeoutSec: number, signal: AbortSignal) {
  const current = await getApproval(id);
  if (current.status !== 'PENDING') return current;

  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, timeoutSec * 1000);
    const unsubscribe = eventBus.subscribe((e) => {
      if (e.type === 'approval.updated' && (e.payload as { id: string }).id === id) done();
    });
    signal.addEventListener('abort', done);
  });
  return getApproval(id);
}