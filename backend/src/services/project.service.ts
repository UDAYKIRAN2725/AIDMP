import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Prisma, Project } from '@prisma/client';
import { TASK_STATUSES, type TaskStatus } from '@aidmp/shared';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { notFound, badRequest } from '../lib/errors';
import { logger } from '../lib/logger';
import { eventBus } from '../realtime/event-bus';
import type { CreateProjectInput, UpdateProjectInput } from '../validation/project.validation';
import { logActivity } from './activity.service';
import { getSettings } from './settings.service';
import { saveDocument } from './document.service';
import { syncRepository } from './git.service';
import { getCurrentUser } from './user.service';

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'project';

function emptyBreakdown(): Record<TaskStatus, number> {
  return Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
}

async function breakdowns(projectIds: string[]) {
  const rows = await prisma.task.groupBy({
    by: ['projectId', 'status'],
    where: { projectId: { in: projectIds } },
    _count: { _all: true },
  });
  const map = new Map<string, Record<TaskStatus, number>>();
  for (const id of projectIds) map.set(id, emptyBreakdown());
  for (const r of rows) map.get(r.projectId)![r.status] = r._count._all;
  return map;
}

function toDto(p: Project, breakdown: Record<TaskStatus, number>, documentCount: number) {
  // Skipped tasks are decided against by the user, so they don't count towards progress.
  const total = Object.values(breakdown).reduce((a, b) => a + b, 0) - breakdown.SKIPPED;
  const done = breakdown.DONE;
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    status: p.status,
    kind: p.kind,
    gitRepoUrl: p.gitRepoUrl,
    startDate: p.startDate,
    expectedEndDate: p.expectedEndDate,
    workspacePath: p.workspacePath,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    taskCount: total,
    doneTaskCount: done,
    progress: total === 0 ? 0 : Math.round((done / total) * 100),
    documentCount,
  };
}

export async function listProjects(params: { status?: Project['status']; search?: string }) {
  const where: Prisma.ProjectWhereInput = {
    status: params.status,
    ...(params.search
      ? { OR: [{ name: { contains: params.search, mode: 'insensitive' } }, { description: { contains: params.search, mode: 'insensitive' } }] }
      : {}),
  };
  const projects = await prisma.project.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
    include: { _count: { select: { documents: true } } },
  });
  const map = await breakdowns(projects.map((p) => p.id));
  return projects.map((p) => toDto(p, map.get(p.id)!, p._count.documents));
}

export async function getProject(id: string) {
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, email: true, name: true, role: true, avatarUrl: true } },
      documents: { orderBy: { createdAt: 'desc' } },
      gitRepository: true,
      profile: true,
      agents: { include: { currentTask: { select: { id: true, number: true, title: true, status: true } } } },
    },
  });
  if (!project) throw notFound('Project');
  const map = await breakdowns([id]);
  const breakdown = map.get(id)!;
  return {
    ...toDto(project, breakdown, project.documents.length),
    owner: project.owner,
    documents: project.documents.map((d) => ({
      id: d.id,
      projectId: d.projectId,
      originalName: d.originalName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      createdAt: d.createdAt,
    })),
    taskBreakdown: breakdown,
    profile: project.profile,
    settings: await getSettings(id),
    agents: project.agents.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      status: a.status,
      runtime: a.runtime,
      description: a.description,
      lastActivityAt: a.lastActivityAt,
      project: { id: project.id, name: project.name },
      currentTask: a.currentTask,
      executionDurationMs: null,
      currentExecutionStartedAt: null,
    })),
    gitRepository: project.gitRepository
      ? {
          id: project.gitRepository.id,
          projectId: project.id,
          provider: project.gitRepository.provider,
          url: project.gitRepository.url,
          name: project.gitRepository.name,
          defaultBranch: project.gitRepository.defaultBranch,
        }
      : null,
  };
}

export async function createProject(input: CreateProjectInput, file?: Express.Multer.File) {
  const user = await getCurrentUser();
  const id = randomUUID();
  const workspacePath = path.join(env.workspacesDir, `${slugify(input.name)}-${id.slice(0, 8)}`);

  await fs.mkdir(path.join(workspacePath, 'documents'), { recursive: true });
  try {
    await prisma.project.create({
      data: {
        id,
        name: input.name,
        description: input.description ?? null,
        status: input.status,
        kind: input.kind,
        gitRepoUrl: input.gitRepoUrl ?? null,
        startDate: input.startDate ?? null,
        expectedEndDate: input.expectedEndDate ?? null,
        workspacePath,
        ownerId: user.id,
      },
    });
  } catch (err) {
    await fs.rm(workspacePath, { recursive: true, force: true });
    throw err;
  }

  if (input.gitRepoUrl) await syncRepository(id, input.gitRepoUrl);
  await logActivity({ projectId: id, action: 'project.created', message: `Created project "${input.name}"`, actorName: user.name });
  if (file) await saveDocument(id, file);

  eventBus.publish('project.created', { id }, id);
  return getProject(id);
}

export async function updateProject(id: string, input: UpdateProjectInput) {
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) throw notFound('Project');

  const start = input.startDate !== undefined ? input.startDate : existing.startDate;
  const end = input.expectedEndDate !== undefined ? input.expectedEndDate : existing.expectedEndDate;
  if (start && end && end < start) throw badRequest('Expected completion date must be on or after the start date');

  await prisma.project.update({
    where: { id },
    data: {
      name: input.name,
      description: input.description,
      status: input.status,
      kind: input.kind,
      gitRepoUrl: input.gitRepoUrl,
      startDate: input.startDate,
      expectedEndDate: input.expectedEndDate,
    },
  });

  if (input.gitRepoUrl !== undefined) await syncRepository(id, input.gitRepoUrl);
  if (input.status && input.status !== existing.status) {
    await logActivity({
      projectId: id,
      action: 'project.status_changed',
      message: `Project status changed from ${existing.status} to ${input.status}`,
      metadata: { from: existing.status, to: input.status },
    });
    eventBus.publish('project.status_changed', { id, status: input.status }, id);
  } else {
    await logActivity({ projectId: id, action: 'project.updated', message: 'Updated project details' });
  }
  return getProject(id);
}

export async function deleteProject(id: string) {
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) throw notFound('Project');
  await prisma.project.delete({ where: { id } });

  // Only ever delete inside the configured workspaces directory.
  if (existing.workspacePath && path.resolve(existing.workspacePath).startsWith(env.workspacesDir + path.sep)) {
    await fs.rm(existing.workspacePath, { recursive: true, force: true }).catch((err) => logger.warn({ err }, 'Failed to remove workspace'));
  }
  eventBus.publish('project.deleted', { id }, id);
}

export async function listProjectActivities(id: string, limit = 50) {
  const exists = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw notFound('Project');
  return prisma.projectActivity.findMany({ where: { projectId: id }, orderBy: { createdAt: 'desc' }, take: limit });
}
