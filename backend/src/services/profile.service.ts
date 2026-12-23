import { prisma } from '../lib/prisma';
import { notFound } from '../lib/errors';
import { eventBus } from '../realtime/event-bus';
import { logActivity } from './activity.service';

export interface ProfileInput {
  summary: string;
  techStack?: string | null;
  structure?: string | null;
  conventions?: string | null;
  buildCommand?: string | null;
  testCommand?: string | null;
  runCommand?: string | null;
  defaultBranch?: string | null;
}

export async function getProfile(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) throw notFound('Project');
  return prisma.projectProfile.findUnique({ where: { projectId } });
}

/** Creates or replaces the project profile. Used by the agent (after analysis) and by the user (manual edits). */
export async function saveProfile(projectId: string, input: ProfileInput, by: { jobId?: string | null; actorType: 'AGENT' | 'USER'; actorName: string }) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) throw notFound('Project');
  const data = {
    summary: input.summary,
    techStack: input.techStack ?? null,
    structure: input.structure ?? null,
    conventions: input.conventions ?? null,
    buildCommand: input.buildCommand ?? null,
    testCommand: input.testCommand ?? null,
    runCommand: input.runCommand ?? null,
    defaultBranch: input.defaultBranch ?? null,
  };
  const profile = await prisma.projectProfile.upsert({
    where: { projectId },
    create: { projectId, ...data, analyzedByJobId: by.jobId ?? null },
    update: { ...data, ...(by.jobId ? { analyzedByJobId: by.jobId } : {}) },
  });
  await logActivity({
    projectId,
    actorType: by.actorType,
    actorName: by.actorName,
    action: 'profile.saved',
    message: by.actorType === 'AGENT' ? 'Saved the project profile from the repository analysis' : 'Edited the project profile',
  });
  eventBus.publish('profile.updated', { projectId }, projectId);
  return profile;
}
