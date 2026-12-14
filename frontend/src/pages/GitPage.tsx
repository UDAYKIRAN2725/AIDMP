import { useQuery } from '@tanstack/react-query';
import { ExternalLink, GitBranch, GitCommit, GitMerge, GitPullRequest, Users } from 'lucide-react';
import { MERGE_STATUSES } from '@aidmp/shared';
import { gitApi } from '../api/endpoints';
import { useProjectScope } from '../context/ProjectContext';
import { Badge, StatusBadge } from '../components/ui/Badge';
import { Card, EmptyState, ErrorState, Loading, PageHeader, StatCard } from '../components/ui/Misc';
import { shortSha, timeAgo, titleCase } from '../lib/format';
import { mergeStatusTone, prStatusTone } from '../lib/status';

export function GitPage() {
  const { projectId } = useProjectScope();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['git', projectId], queryFn: () => gitApi.overview(projectId) });

  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  const openPrs = data.pullRequests.filter((p) => p.prStatus === 'OPEN' || p.prStatus === 'DRAFT').length;

  return (
    <div className="space-y-6">
      <PageHeader title="Git Activity" description="Repositories, branches, commits and pull requests. Mock data; GitHub/GitLab integration plugs into the provider layer later." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Repositories" value={data.repositories.length} icon={<GitBranch className="h-4 w-4" />} />
        <StatCard label="Branches" value={data.branches.length} icon={<GitBranch className="h-4 w-4" />} />
        <StatCard label="Open pull requests" value={openPrs} icon={<GitPullRequest className="h-4 w-4" />} tone="text-sky-400" />
        <StatCard label="Contributors" value={data.contributors.length} icon={<Users className="h-4 w-4" />} />
      </div>

      <Card title="Repositories" bodyClassName="divide-y divide-line">
        {data.repositories.length === 0 && <EmptyState title="No repositories" description="Add a Git repository URL to a project to see it here." />}
        {data.repositories.map((r) => (
          <div key={r.id} className="flex items-center gap-3 px-4 py-2.5">
            <GitBranch className="h-4 w-4 text-zinc-500" />
            <div className="min-w-0 flex-1">
              <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-zinc-200 hover:text-accent">
                {r.name} <ExternalLink className="h-3 w-3" />
              </a>
              <div className="text-2xs text-zinc-500">{r.projectName}</div>
            </div>
            <Badge>{titleCase(r.provider)}</Badge>
            <span className="font-mono text-2xs text-zinc-500">{r.defaultBranch}</span>
          </div>
        ))}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Recent commits" className="lg:col-span-2" bodyClassName="divide-y divide-line max-h-[520px] overflow-y-auto">
          {data.commits.length === 0 && <EmptyState title="No commits" />}
          {data.commits.map((c) => (
            <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
              <GitCommit className="h-4 w-4 shrink-0 text-zinc-500" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-zinc-200">{c.title}</div>
                <div className="truncate text-2xs text-zinc-500">
                  {c.authorName} · {c.repositoryName} · <span className="font-mono">{c.branch}</span>
                  {c.task && <> · task #{c.task.number}</>}
                </div>
              </div>
              <span className="text-2xs tabular-nums"><span className="text-emerald-400">+{c.additions}</span> <span className="text-rose-400">−{c.deletions}</span></span>
              <span className="font-mono text-2xs text-zinc-500">{shortSha(c.sha)}</span>
              <span className="w-14 text-right text-2xs text-zinc-500">{timeAgo(c.occurredAt)}</span>
            </div>
          ))}
        </Card>

        <div className="space-y-4">
          <Card title="Merge status">
            <div className="space-y-2">
              {MERGE_STATUSES.map((m) => (
                <div key={m} className="flex items-center justify-between text-sm">
                  <StatusBadge value={m} tones={mergeStatusTone} />
                  <span className="tabular-nums text-zinc-300">{data.mergeSummary[m]}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Contributors" bodyClassName="divide-y divide-line">
            {data.contributors.length === 0 && <EmptyState title="No contributors" />}
            {data.contributors.map((c) => (
              <div key={c.name} className="flex items-center gap-3 px-4 py-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-3 text-[9px] font-semibold text-zinc-300">{c.name.slice(0, 2).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-zinc-200">{c.name}</div>
                  <div className="text-2xs text-zinc-500">active {timeAgo(c.lastActiveAt)}</div>
                </div>
                <div className="text-right text-2xs">
                  <div className="text-zinc-300">{c.commits} commits</div>
                  <div><span className="text-emerald-400">+{c.additions}</span> <span className="text-rose-400">−{c.deletions}</span></div>
                </div>
              </div>
            ))}
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Pull requests" bodyClassName="divide-y divide-line">
          {data.pullRequests.length === 0 && <EmptyState title="No pull requests" />}
          {data.pullRequests.map((p) => (
            <div key={p.id} className="flex items-center gap-3 px-4 py-2.5">
              {p.prStatus === 'MERGED' ? <GitMerge className="h-4 w-4 text-violet-400" /> : <GitPullRequest className="h-4 w-4 text-sky-400" />}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-zinc-200">
                  <span className="text-zinc-500">#{p.prNumber}</span> {p.title}
                </div>
                <div className="truncate text-2xs text-zinc-500">
                  {p.repositoryName} · <span className="font-mono">{p.branch} → {p.baseBranch}</span> · {p.authorName} · {timeAgo(p.occurredAt)}
                </div>
              </div>
              {p.prStatus && <StatusBadge value={p.prStatus} tones={prStatusTone} />}
              {p.mergeStatus && p.prStatus !== 'MERGED' && <StatusBadge value={p.mergeStatus} tones={mergeStatusTone} dot={false} />}
            </div>
          ))}
        </Card>

        <Card title="Branches" bodyClassName="divide-y divide-line max-h-[480px] overflow-y-auto">
          {data.branches.length === 0 && <EmptyState title="No branches" />}
          {data.branches.map((b) => (
            <div key={`${b.repositoryName}:${b.name}`} className="flex items-center gap-3 px-4 py-2.5">
              <GitBranch className="h-4 w-4 shrink-0 text-zinc-500" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-mono text-xs text-zinc-200">
                  {b.name} {b.isDefault && <Badge>default</Badge>}
                </div>
                <div className="truncate text-2xs text-zinc-500">
                  {b.repositoryName} · {b.commitCount} commits{b.lastAuthor && ` · last by ${b.lastAuthor} ${timeAgo(b.lastCommitAt)}`}
                </div>
              </div>
              {b.mergeStatus && <StatusBadge value={b.mergeStatus} tones={mergeStatusTone} />}
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
