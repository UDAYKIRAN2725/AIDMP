import type { GitProvider as GitProviderEnum, Prisma } from '@prisma/client';
import type { GitRepositoryInfo } from '@aidmp/shared';
import { DbGitProvider } from '../integrations/git/db-git-provider';
import type { GitProviderClient } from '../integrations/git/git-provider';
import { badRequest } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { eventBus } from '../realtime/event-bus';
import { logActivity } from './activity.service';

// Swap this for a GitHub/GitLab-backed client in a later phase.
const provider: GitProviderClient = new DbGitProvider();
export const getGitProvider = () => provider;

function parseRepoUrl(url: string): { provider: GitProviderEnum; name: string } {
  let host = '';
  let pathname = '';
  try {
    const u = new URL(url);
    host = u.hostname.toLowerCase();
    pathname = u.pathname;
  } catch {
    /* validated upstream */
  }
  const name = pathname.replace(/\.git$/i, '').split('/').filter(Boolean).slice(-2).join('/') || url;
  const p: GitProviderEnum = host.includes('github') ? 'GITHUB' : host.includes('gitlab') ? 'GITLAB' : host.includes('bitbucket') ? 'BITBUCKET' : 'OTHER';
  return { provider: p, name };
}

/** Keeps the project's GitRepository row in sync with project.gitRepoUrl. */
export async function syncRepository(projectId: string, url: string | null) {
  if (!url) {
    await prisma.gitRepository.deleteMany({ where: { projectId } });
    return;
  }
  const { provider: p, name } = parseRepoUrl(url);
  await prisma.gitRepository.upsert({
    where: { projectId },
    create: { projectId, url, name, provider: p },
    update: { url, name, provider: p },
  });
}

/** Records a commit / PR / merge reported by an agent (or, later, a provider webhook). */
export async function reportActivity(input: {
  projectId: string;
  taskId?: string | null;
  type: Prisma.GitActivityCreateInput['type'];
  title: string;
  branch: string;
  baseBranch?: string | null;
  sha?: string | null;
  authorName: string;
  prNumber?: number | null;
  prStatus?: Prisma.GitActivityCreateInput['prStatus'];
  mergeStatus?: Prisma.GitActivityCreateInput['mergeStatus'];
  additions?: number;
  deletions?: number;
  occurredAt?: Date;
}) {
  const project = await prisma.project.findUnique({ where: { id: input.projectId }, include: { gitRepository: true } });
  if (!project) throw badRequest('Project does not exist');
  let repo = project.gitRepository;
  if (!repo) {
    if (!project.gitRepoUrl) throw badRequest('Project has no Git repository URL. Set gitRepoUrl on the project first.');
    await syncRepository(project.id, project.gitRepoUrl);
    repo = await prisma.gitRepository.findUnique({ where: { projectId: project.id } });
  }
  if (input.taskId && !(await prisma.task.findFirst({ where: { id: input.taskId, projectId: input.projectId }, select: { id: true } }))) {
    throw badRequest('Task does not exist in this project');
  }
  const { projectId, ...rest } = input;
  const activity = await prisma.gitActivity.create({
    data: { ...rest, repositoryId: repo!.id, taskId: input.taskId ?? null, occurredAt: input.occurredAt ?? new Date() },
  });
  const label = input.type === 'COMMIT' ? `Committed ${input.sha?.slice(0, 7) ?? ''} on ${input.branch}` : input.type === 'MERGE' ? `Merged into ${input.branch}` : `Pull request #${input.prNumber ?? '?'} ${input.prStatus?.toLowerCase() ?? ''}`;
  await logActivity({ projectId, actorType: 'AGENT', actorName: input.authorName, action: `git.${input.type.toLowerCase()}`, message: `${label}: ${input.title}` });
  eventBus.publish('git.activity', { id: activity.id, type: activity.type }, projectId);
  return activity;
}

export async function getOverview(params: { projectId?: string }) {
  const repos = await prisma.gitRepository.findMany({
    where: { projectId: params.projectId },
    include: { project: { select: { name: true } } },
    orderBy: { name: 'asc' },
  });
  const repositories: GitRepositoryInfo[] = repos.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    projectName: r.project.name,
    provider: r.provider,
    url: r.url,
    name: r.name,
    defaultBranch: r.defaultBranch,
  }));
  const data = await getGitProvider().getOverview(repositories);
  return { repositories, ...data };
}
