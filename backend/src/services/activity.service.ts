import type { ActorType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { eventBus } from '../realtime/event-bus';

interface LogInput {
  projectId: string;
  actorType?: ActorType;
  actorName?: string;
  action: string;
  message: string;
  metadata?: Prisma.InputJsonValue;
}

export async function logActivity(input: LogInput) {
  const activity = await prisma.projectActivity.create({
    data: {
      projectId: input.projectId,
      actorType: input.actorType ?? 'USER',
      actorName: input.actorName ?? 'Alex Morgan',
      action: input.action,
      message: input.message,
      metadata: input.metadata,
    },
  });
  eventBus.publish('project.activity', activity, input.projectId);
  return activity;
}

export function listActivities(params: { projectId?: string; limit?: number }) {
  return prisma.projectActivity.findMany({
    where: { projectId: params.projectId },
    orderBy: { createdAt: 'desc' },
    take: params.limit ?? 20,
    include: { project: { select: { id: true, name: true } } },
  });
}
