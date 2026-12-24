import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, AlertOctagon, Bot, CheckCircle2, FolderKanban, GitCommit, ListTodo, Loader, TestTube2, XCircle } from 'lucide-react';
import { TASK_STATUSES } from '@aidmp/shared';
import { miscApi } from '../api/endpoints';
import { useProjectScope } from '../context/ProjectContext';
import { Card, EmptyState, ErrorState, Loading, PageHeader, StatCard } from '../components/ui/Misc';
import { StatusBadge } from '../components/ui/Badge';
import { formatDuration, shortSha, timeAgo, titleCase } from '../lib/format';
import { agentStatusTone, projectStatusTone, severityTone, taskStatusTone, toneHex } from '../lib/status';

const tooltipStyle = {
  contentStyle: { background: '#ffffff', border: '1px solid #d3e6da', borderRadius: 10, fontSize: 12, boxShadow: '0 8px 24px -12px rgba(14,70,50,0.3)' },
  labelStyle: { color: '#14523b', fontWeight: 600 },
  itemStyle: { color: '#43705a' },
  cursor: { fill: 'rgba(18,128,74,0.06)' },
};

export function DashboardPage() {
  const { projectId } = useProjectScope();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dashboard', projectId], queryFn: () => miscApi.dashboard(projectId), refetchInterval: 30_000 });

  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  const t = data.totals;

  const pieData = TASK_STATUSES.map((s) => ({ name: titleCase(s), value: data.taskStatusBreakdown[s], color: toneHex[taskStatusTone[s]] })).filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="Overview of projects, tasks, agents and quality across your workspace." />

      {t.pendingApprovals > 0 && (
        <Link to="/inbox" className="flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 hover:bg-amber-500/15">
          <AlertOctagon className="h-4 w-4 shrink-0" />
          <span className="flex-1">
            {t.pendingApprovals} agent {t.pendingApprovals === 1 ? 'request is' : 'requests are'} waiting for your input. Development is paused until you respond.
          </span>
          <span className="text-xs font-medium">Open inbox →</span>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total projects" value={t.projects} icon={<FolderKanban className="h-4 w-4" />} />
        <StatCard label="Active projects" value={t.activeProjects} hint="In progress or testing" icon={<Activity className="h-4 w-4" />} tone="text-sky-400" />
        <StatCard label="Completed projects" value={t.completedProjects} icon={<CheckCircle2 className="h-4 w-4" />} tone="text-emerald-400" />
        <StatCard label="Total tasks" value={t.tasks} icon={<ListTodo className="h-4 w-4" />} />
        <StatCard label="Tasks in progress" value={t.tasksInProgress} icon={<Loader className="h-4 w-4" />} tone="text-sky-400" />
        <StatCard label="Failed tasks" value={t.failedTasks} icon={<XCircle className="h-4 w-4" />} tone="text-rose-400" />
        <StatCard label="Active AI agents" value={t.activeAgents} hint={`${data.agents.length} registered`} icon={<Bot className="h-4 w-4" />} tone="text-violet-400" />
        <StatCard label="Test success rate" value={`${t.testSuccessRate}%`} icon={<TestTube2 className="h-4 w-4" />} tone={t.testSuccessRate >= 90 ? 'text-emerald-400' : 'text-amber-400'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Project progress" className="lg:col-span-2">
          {data.projectProgress.length === 0 ? (
            <EmptyState title="No projects yet" />
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(180, data.projectProgress.length * 36)}>
              <BarChart data={data.projectProgress} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} stroke="#7e9f8d" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" width={170} stroke="#2f6a52" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip {...tooltipStyle} formatter={(v: number, _n, p) => [`${v}% (${p.payload.done}/${p.payload.total} tasks)`, 'Progress']} />
                <Bar dataKey="progress" radius={[0, 6, 6, 0]} barSize={14} isAnimationActive={false}>
                  {data.projectProgress.map((p) => (
                    <Cell key={p.id} fill={toneHex[projectStatusTone[p.status]]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Tasks by status">
          {pieData.length === 0 ? (
            <EmptyState title="No tasks yet" />
          ) : (
            <>
              <ResponsiveContainer width="100%" height={170}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={2} stroke="none" isAnimationActive={false}>
                    {pieData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip {...tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
                {pieData.map((d) => (
                  <div key={d.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-zinc-400">
                      <span className="h-2 w-2 rounded-sm" style={{ background: d.color }} /> {d.name}
                    </span>
                    <span className="tabular-nums text-zinc-300">{d.value}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Agent execution status" action={<Link to="/agents" className="text-xs text-accent hover:underline">View all</Link>} bodyClassName="divide-y divide-line">
          {data.agents.length === 0 && <EmptyState title="No agents" />}
          {data.agents.slice(0, 6).map((a) => (
            <Link key={a.id} to={`/agents/${a.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
              <Bot className="h-4 w-4 shrink-0 text-zinc-500" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm text-zinc-200">
                  {a.name} <span className="text-2xs text-zinc-500">{titleCase(a.type)}</span>
                </div>
                <div className="truncate text-2xs text-zinc-500">{a.currentTask ? `#${a.currentTask.number} ${a.currentTask.title}` : 'No current task'}</div>
              </div>
              <span className="text-2xs tabular-nums text-zinc-500">{formatDuration(a.executionDurationMs)}</span>
              <StatusBadge value={a.status} tones={agentStatusTone} />
            </Link>
          ))}
        </Card>

        <Card title="Recent activity" bodyClassName="divide-y divide-line">
          {data.recentActivities.length === 0 && <EmptyState title="No activity yet" />}
          {data.recentActivities.map((a) => (
            <div key={a.id} className="flex gap-3 px-4 py-2.5">
              <div className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-600" />
              <div className="min-w-0 flex-1">
                <div className="text-sm text-zinc-300">{a.message}</div>
                <div className="text-2xs text-zinc-500">
                  {a.actorName} · {a.project?.name} · {timeAgo(a.createdAt)}
                </div>
              </div>
            </div>
          ))}
        </Card>

        <Card title="Recent commits" action={<Link to="/git" className="text-xs text-accent hover:underline">View all</Link>} bodyClassName="divide-y divide-line">
          {data.recentCommits.length === 0 && <EmptyState title="No commits yet" />}
          {data.recentCommits.map((c) => (
            <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
              <GitCommit className="h-4 w-4 shrink-0 text-zinc-500" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-zinc-200">{c.title}</div>
                <div className="text-2xs text-zinc-500">
                  {c.authorName} · {c.repositoryName} · <span className="font-mono">{c.branch}</span>
                </div>
              </div>
              <span className="font-mono text-2xs text-zinc-500">{shortSha(c.sha)}</span>
              <span className="w-14 text-right text-2xs text-zinc-500">{timeAgo(c.occurredAt)}</span>
            </div>
          ))}
        </Card>

        <Card title="Recent errors & failed tests" action={<Link to="/testing" className="text-xs text-accent hover:underline">View all</Link>} bodyClassName="divide-y divide-line">
          {data.recentErrors.length === 0 && data.failedTests.length === 0 && <EmptyState title="No open errors" description="Everything is passing." />}
          {data.recentErrors.map((e) => (
            <div key={e.id} className="flex items-start gap-3 px-4 py-2.5">
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-zinc-200">{e.message}</div>
                <div className="text-2xs text-zinc-500">
                  {e.project.name}
                  {e.task && ` · #${e.task.number}`} · {timeAgo(e.createdAt)}
                </div>
              </div>
              <StatusBadge value={e.severity} tones={severityTone} />
            </div>
          ))}
          {data.failedTests.slice(0, 3).map((t) => (
            <div key={t.id} className="flex items-start gap-3 px-4 py-2.5">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-zinc-200">
                  {t.suiteName}: {t.failedTests} of {t.totalTests} failed
                </div>
                <div className="text-2xs text-zinc-500">
                  {t.project.name} · <span className="font-mono">{shortSha(t.commitSha)}</span> · {timeAgo(t.executedAt)}
                </div>
              </div>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
