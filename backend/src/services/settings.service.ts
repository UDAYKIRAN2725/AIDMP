import type { AutonomyLevel, ProjectSettings } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { notFound } from '../lib/errors';
import { eventBus } from '../realtime/event-bus';
import { logActivity } from './activity.service';

export const DEFAULT_SETTINGS = {
  autonomy: 'STANDARD' as AutonomyLevel,
  maxFixAttempts: 2,
  featureBranchPrefix: 'feature',
  bugfixBranchPrefix: 'fix',
  baseBranch: null as string | null,
  maxRunMinutes: null as number | null,
  guidelines: null as string | null,
};

export interface SettingsInput {
  autonomy?: AutonomyLevel;
  maxFixAttempts?: number;
  featureBranchPrefix?: string;
  bugfixBranchPrefix?: string;
  baseBranch?: string | null;
  maxRunMinutes?: number | null;
  guidelines?: string | null;
}

const toDto = (projectId: string, s: ProjectSettings | null) => ({
  projectId,
  autonomy: s?.autonomy ?? DEFAULT_SETTINGS.autonomy,
  maxFixAttempts: s?.maxFixAttempts ?? DEFAULT_SETTINGS.maxFixAttempts,
  featureBranchPrefix: s?.featureBranchPrefix ?? DEFAULT_SETTINGS.featureBranchPrefix,
  bugfixBranchPrefix: s?.bugfixBranchPrefix ?? DEFAULT_SETTINGS.bugfixBranchPrefix,
  baseBranch: s?.baseBranch ?? null,
  maxRunMinutes: s?.maxRunMinutes ?? null,
  guidelines: s?.guidelines ?? null,
});

/** Settings with defaults applied, so callers never deal with a missing row. */
export async function getSettings(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, settings: true } });
  if (!project) throw notFound('Project');
  return toDto(projectId, project.settings);
}

export async function saveSettings(projectId: string, input: SettingsInput) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) throw notFound('Project');
  const saved = await prisma.projectSettings.upsert({
    where: { projectId },
    create: { projectId, ...input },
    update: input,
  });
  await logActivity({ projectId, action: 'settings.updated', message: 'Updated the agent settings' });
  eventBus.publish('settings.updated', { projectId }, projectId);
  return toDto(projectId, saved);
}
