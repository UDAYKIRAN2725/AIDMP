import type { MergeStatus } from '@aidmp/shared';
import type { GitOverview, GitRepositoryInfo } from '@aidmp/shared';
import { prisma } from '../../lib/prisma';
import type { GitProviderClient } from './git-provider';

const taskRef = { select: { id: true, number: true, title: true, status: true } };

export class DbGitProvider implements GitProviderClient {
  readonly name = 'database-mock';

  async getOverview(repositories: GitRepositoryInfo[]): Promise<Omit<GitOverview, 'repositories'>> {
    const repoIds = repositories.map((r) => r.id);
    const repoName = new Map(repositories.map((r) => [r.id, r.name]));
    const defaults = new Map(repositories.map((r) => [r.id, r.defaultBranch]));

    const activities = await prisma.gitActivity.findMany({
      where: { repositoryId: { in: repoIds } },
      orderBy: { occurredAt: 'desc' },
      take: 1000,
      include: { task: taskRef },
    });

    const commits = activities
      .filter((a) => a.type === 'COMMIT' || a.type === 'MERGE')
      .map((a) => ({
        id: a.id,
        sha: a.sha,
        title: a.title,
        branch: a.branch,
        authorName: a.authorName,
        additions: a.additions,
        deletions: a.deletions,
        occurredAt: a.occurredAt.toISOString(),
        repositoryName: repoName.get(a.repositoryId) ?? '',
        task: a.task,
      }));

    const prs = activities.filter((a) => a.type === 'PULL_REQUEST');
    const pullRequests = prs.map((a) => ({
      id: a.id,
      prNumber: a.prNumber,
      title: a.title,
      branch: a.branch,
      baseBranch: a.baseBranch,
      authorName: a.authorName,
      prStatus: a.prStatus,
      mergeStatus: a.mergeStatus,
      occurredAt: a.occurredAt.toISOString(),
      repositoryName: repoName.get(a.repositoryId) ?? '',
    }));

    const mergeSummary: Record<MergeStatus, number> = { PENDING: 0, CLEAN: 0, CONFLICTS: 0, MERGED: 0 };
    for (const pr of prs) if (pr.mergeStatus) mergeSummary[pr.mergeStatus]++;

    // Branches are derived from activity: one per (repository, branch).
    const branchMap = new Map<string, import('@aidmp/shared').GitBranch>();
    for (const a of activities) {
      const key = `${a.repositoryId}:${a.branch}`;
      let b = branchMap.get(key);
      if (!b) {
        b = {
          name: a.branch,
          repositoryName: repoName.get(a.repositoryId) ?? '',
          isDefault: defaults.get(a.repositoryId) === a.branch,
          commitCount: 0,
          lastCommitAt: null,
          lastAuthor: null,
          openPullRequest: false,
          mergeStatus: null,
        };
        branchMap.set(key, b);
      }
      if (a.type === 'COMMIT' || a.type === 'MERGE') {
        b.commitCount++;
        if (!b.lastCommitAt) {
          b.lastCommitAt = a.occurredAt.toISOString();
          b.lastAuthor = a.authorName;
        }
      }
      if (a.type === 'PULL_REQUEST' && !b.mergeStatus) {
        b.openPullRequest = a.prStatus === 'OPEN' || a.prStatus === 'DRAFT';
        b.mergeStatus = a.mergeStatus;
      }
    }
    const branches = [...branchMap.values()].sort((x, y) => Number(y.isDefault) - Number(x.isDefault) || (y.lastCommitAt ?? '').localeCompare(x.lastCommitAt ?? ''));

    const contributorMap = new Map<string, import('@aidmp/shared').GitContributor>();
    for (const c of commits) {
      const cur = contributorMap.get(c.authorName) ?? { name: c.authorName, commits: 0, additions: 0, deletions: 0, lastActiveAt: c.occurredAt };
      cur.commits++;
      cur.additions += c.additions;
      cur.deletions += c.deletions;
      if (c.occurredAt > cur.lastActiveAt) cur.lastActiveAt = c.occurredAt;
      contributorMap.set(c.authorName, cur);
    }
    const contributors = [...contributorMap.values()].sort((a, b) => b.commits - a.commits);

    return { branches, commits: commits.slice(0, 50), pullRequests: pullRequests.slice(0, 30), contributors, mergeSummary };
  }
}
