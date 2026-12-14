import type { GitProvider as GitProviderEnum } from '@prisma/client';
import type { GitRepositoryInfo } from '@aidmp/shared';
import { DbGitProvider } from '../integrations/git/db-git-provider';
import type { GitProviderClient } from '../integrations/git/git-provider';
import { prisma } from '../lib/prisma';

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
