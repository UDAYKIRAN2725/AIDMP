import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, notFound } from '../lib/errors';
import { eventBus } from '../realtime/event-bus';
import type { CreateTaskInput, UpdateTaskInput } from '../validation/task.validation';
import { logActivity } from './activity.service';

const taskInclude = {
  project: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true, type: true } },
  dependencies: { include: { dependsOn: { select: { id: true, number: true, title: true, status: true } } } },
} satisfies Prisma.TaskInclude;

type TaskWithRelations = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

function toDto(t: TaskWithRelations) {
  const { dependencies, ...rest } = t;
  return { ...rest, dependencies: dependencies.map((d) => d.dependsOn) };
}

export async function listTasks(params: {
  projectId?: string;
  status?: Prisma.TaskWhereInput['status'];
  priority?: Prisma.TaskWhereInput['priority'];
  assigneeId?: string;
  search?: string;
}) {
  const where: Prisma.TaskWhereInput = {
    projectId: params.projectId,
    status: params.status,
    priority: params.priority,
    assigneeId: params.assigneeId,
    ...(params.search
      ? { OR: [{ title: { contains: params.search, mode: 'insensitive' } }, { description: { contains: params.search, mode: 'insensitive' } }] }
      : {}),
  };
  const tasks = await prisma.task.findMany({
    where,
    include: taskInclude,
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  });
  return tasks.map(toDto);
}

export async function getTask(id: string) {
  const task = await prisma.task.findUnique({ where: { id }, include: taskInclude });
  if (!task) throw notFound('Task');
  return toDto(task);
}

async function assertAssignee(assigneeId: string | null | undefined) {
  if (!assigneeId) return;
  const agent = await prisma.agent.findUnique({ where: { id: assigneeId }, select: { id: true } });
  if (!agent) throw badRequest('Assigned agent does not exist');
}

async function assertDependencies(projectId: string, taskId: string | null, dependsOnIds: string[]) {
  const unique = [...new Set(dependsOnIds)];
  if (unique.length === 0) return unique;
  if (taskId && unique.includes(taskId)) throw badRequest('A task cannot depend on itself');

  const found = await prisma.task.findMany({ where: { id: { in: unique }, projectId }, select: { id: true } });
  if (found.length !== unique.length) throw badRequest('Dependencies must be existing tasks in the same project');

  if (taskId) {
    // Reject cycles: walk existing edges from each new dependency; reaching taskId means a cycle.
    const edges = await prisma.taskDependency.findMany({ where: { task: { projectId } }, select: { taskId: true, dependsOnTaskId: true } });
    const adj = new Map<string, string[]>();
    for (const e of edges) {
      if (e.taskId === taskId) continue; // this task's edges are being replaced
      adj.set(e.taskId, [...(adj.get(e.taskId) ?? []), e.dependsOnTaskId]);
    }
    const seen = new Set<string>();
    const stack = [...unique];
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === taskId) throw badRequest('Dependencies would create a circular dependency');
      if (seen.has(cur)) continue;
      seen.add(cur);
      stack.push(...(adj.get(cur) ?? []));
    }
  }
  return unique;
}

async function nextPosition(projectId: string, status: Prisma.TaskWhereInput['status']) {
  const agg = await prisma.task.aggregate({ where: { projectId, status }, _max: { position: true } });
  return (agg._max.position ?? -1) + 1;
}

export async function createTask(input: CreateTaskInput) {
  const project = await prisma.project.findUnique({ where: { id: input.projectId }, select: { id: true } });
  if (!project) throw badRequest('Project does not exist');
  await assertAssignee(input.assigneeId);
  const deps = await assertDependencies(input.projectId, null, input.dependsOnIds);

  const task = await prisma.task.create({
    data: {
      projectId: input.projectId,
      title: input.title,
      description: input.description ?? null,
      acceptanceCriteria: input.acceptanceCriteria ?? null,
      status: input.status,
      priority: input.priority,
      assigneeId: input.assigneeId ?? null,
      dueDate: input.dueDate ?? null,
      position: await nextPosition(input.projectId, input.status),
      dependencies: { create: deps.map((dependsOnTaskId) => ({ dependsOnTaskId })) },
    },
    include: taskInclude,
  });
  await logActivity({ projectId: task.projectId, action: 'task.created', message: `Created task #${task.number} "${task.title}"`, metadata: { taskId: task.id } });
  eventBus.publish('task.created', { id: task.id }, task.projectId);
  return toDto(task);
}

export async function updateTask(id: string, input: UpdateTaskInput) {
  const existing = await prisma.task.findUnique({ where: { id } });
  if (!existing) throw notFound('Task');

  if (input.assigneeId !== undefined) await assertAssignee(input.assigneeId);
  const deps = input.dependsOnIds ? await assertDependencies(existing.projectId, id, input.dependsOnIds) : undefined;
  const statusChanged = input.status !== undefined && input.status !== existing.status;

  const task = await prisma.$transaction(async (tx) => {
    if (deps) await tx.taskDependency.deleteMany({ where: { taskId: id } });
    return tx.task.update({
      where: { id },
      data: {
        title: input.title,
        description: input.description,
        acceptanceCriteria: input.acceptanceCriteria,
        status: input.status,
        priority: input.priority,
        assigneeId: input.assigneeId,
        dueDate: input.dueDate,
        ...(statusChanged ? { position: await nextPosition(existing.projectId, input.status) } : {}),
        ...(deps ? { dependencies: { create: deps.map((dependsOnTaskId) => ({ dependsOnTaskId })) } } : {}),
      },
      include: taskInclude,
    });
  });

  await logActivity({
    projectId: task.projectId,
    action: statusChanged ? 'task.status_changed' : 'task.updated',
    message: statusChanged
      ? `Task #${task.number} "${task.title}" moved from ${existing.status} to ${task.status}`
      : `Updated task #${task.number} "${task.title}"`,
    metadata: { taskId: task.id },
  });
  eventBus.publish('task.updated', { id: task.id, status: task.status }, task.projectId);
  return toDto(task);
}

export async function deleteTask(id: string) {
  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) throw notFound('Task');
  await prisma.task.delete({ where: { id } });
  await logActivity({ projectId: task.projectId, action: 'task.deleted', message: `Deleted task #${task.number} "${task.title}"` });
  eventBus.publish('task.deleted', { id }, task.projectId);
}
