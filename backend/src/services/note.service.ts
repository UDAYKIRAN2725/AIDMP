import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, notFound } from '../lib/errors';
import { eventBus } from '../realtime/event-bus';
import { logActivity } from './activity.service';
import { getCurrentUser } from './user.service';

const include = { task: { select: { id: true, number: true, title: true } } } satisfies Prisma.NoteInclude;

export async function listNotes(params: { projectId: string; taskId?: string; limit?: number }) {
  const project = await prisma.project.findUnique({ where: { id: params.projectId }, select: { id: true } });
  if (!project) throw notFound('Project');
  const notes = await prisma.note.findMany({
    where: { projectId: params.projectId, taskId: params.taskId },
    orderBy: { createdAt: 'desc' },
    take: params.limit ?? 50,
    include,
  });
  return notes.reverse(); // oldest first, like a thread
}

async function create(projectId: string, input: { taskId?: string | null; body: string }, author: { type: 'USER' | 'AGENT'; name: string }) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) throw notFound('Project');
  if (input.taskId && !(await prisma.task.findFirst({ where: { id: input.taskId, projectId }, select: { id: true } }))) {
    throw badRequest('Task does not exist in this project');
  }
  const note = await prisma.note.create({
    data: { projectId, taskId: input.taskId ?? null, body: input.body, authorType: author.type, authorName: author.name },
    include,
  });
  await logActivity({
    projectId,
    actorType: author.type,
    actorName: author.name,
    action: author.type === 'USER' ? 'note.sent' : 'note.replied',
    message: `${author.type === 'USER' ? 'Note for the agent' : 'Agent note'}${note.task ? ` on #${note.task.number}` : ''}: ${input.body.slice(0, 120)}`,
    metadata: { noteId: note.id },
  });
  eventBus.publish('note.created', { id: note.id }, projectId);
  return note;
}

/** A note from the user. The agent receives it at its next job checkpoint. */
export async function createUserNote(projectId: string, input: { taskId?: string | null; body: string }) {
  return create(projectId, input, { type: 'USER', name: (await getCurrentUser()).name });
}

export const createAgentNote = (projectId: string, input: { taskId?: string | null; body: string; actorName?: string }) =>
  create(projectId, input, { type: 'AGENT', name: input.actorName ?? 'Agent' });

/**
 * Returns the user's notes the agent has not seen yet, and marks them delivered.
 * Called by the job checkpoint, so the user can steer a running job from the UI.
 */
export async function takeUndeliveredNotes(projectId: string) {
  // One atomic statement: claim up to 20 undelivered user notes and mark them delivered. SKIP LOCKED means two
  // checkpoints running at the same time never receive the same note.
  const claimed = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "notes" SET "deliveredAt" = now()
    WHERE "id" IN (
      SELECT "id" FROM "notes"
      WHERE "projectId" = ${projectId}::uuid AND "authorType" = 'USER'::"ActorType" AND "deliveredAt" IS NULL
      ORDER BY "createdAt" ASC
      LIMIT 20
      FOR UPDATE SKIP LOCKED
    )
    RETURNING "id"`;
  if (claimed.length === 0) return [];
  const notes = await prisma.note.findMany({ where: { id: { in: claimed.map((c) => c.id) } }, orderBy: { createdAt: 'asc' }, include });
  eventBus.publish('note.delivered', { count: notes.length }, projectId);
  return notes.map((n) => ({
    id: n.id,
    taskId: n.taskId,
    taskNumber: n.task?.number ?? null,
    taskTitle: n.task?.title ?? null,
    body: n.body,
    createdAt: n.createdAt,
  }));
}
