import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpToLine, GitBranch, Pause, Play, PlugZap, Square, Trash2 } from 'lucide-react';
import type { Job, JobType, Worker } from '@aidmp/shared';
import { jobsApi, projectsApi, queueApi, workersApi } from '../api/endpoints';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, EmptyState, PageHeader, Select } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { timeAgo, titleCase } from '../lib/format';
import { jobStatusTone } from '../lib/status';

const TYPE_LABEL: Record<JobType, string> = { BUILD_PROJECT: 'Project build', ANALYZE_REPO: 'Repository analysis', FEATURE: 'Feature', BUGFIX: 'Bug fix' };
const jobName = (j: Job) => (j.title ? `${TYPE_LABEL[j.type]}: ${j.title}` : TYPE_LABEL[j.type]);

/** Everything that runs in parallel: agent sessions, the jobs they work on, and the queue of waiting jobs. */
export function WorkPage() {
  const qc = useQueryClient();
  const toast = useToast();

  const workers = useQuery({ queryKey: ['workers'], queryFn: workersApi.list, refetchInterval: 4_000 });
  const queue = useQuery({ queryKey: ['queue'], queryFn: queueApi.get, refetchInterval: 4_000 });
  const jobs = useQuery({ queryKey: ['jobs', 'all'], queryFn: () => jobsApi.list({ limit: 100 }), refetchInterval: 4_000 });
  const projects = useQuery({ queryKey: ['projects', {}], queryFn: () => projectsApi.list() });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['workers'] });
    qc.invalidateQueries({ queryKey: ['queue'] });
    qc.invalidateQueries({ queryKey: ['jobs'] });
  };
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: refresh, onError: (e: Error) => toast.error(e.message) });

  const running = (jobs.data ?? []).filter((j) => j.status === 'RUNNING' || j.status === 'PAUSED');
  const online = (workers.data ?? []).filter((w) => w.online);
  const waiting = queue.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Work queue" description="Agent sessions, the jobs they are working on, and what is waiting. Different projects run side by side; each project runs one job at a time." />

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Sessions online" value={online.length} />
        <Stat label="Running now" value={running.length} />
        <Stat label="Waiting" value={waiting.length} warn={waiting.length > 0 && online.length === 0} />
      </div>

      {waiting.length > 0 && online.length === 0 && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <PlugZap className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {waiting.length} {waiting.length === 1 ? 'job is' : 'jobs are'} waiting and no agent session is connected. In Kiro, open a project folder and send <span className="font-mono">aidmp connect</span>, or start the AIDMP runner.
          </span>
        </div>
      )}

      <Card title="Agent sessions" bodyClassName="divide-y divide-line">
        {!workers.data?.length && <EmptyState title="No sessions yet" description="A session appears when Kiro connects with “aidmp connect”, or when the runner starts one." />}
        {workers.data?.map((w) => (
          <SessionRow key={w.id} worker={w} projects={projects.data ?? []} onPin={(projectId) => run.mutate(() => workersApi.pin(w.id, projectId))} onRemove={() => run.mutate(() => workersApi.remove(w.id))} />
        ))}
      </Card>

      <Card title="Running" bodyClassName="divide-y divide-line">
        {running.length === 0 && <EmptyState title="Nothing is running" />}
        {running.map((j) => (
          <div key={j.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Badge tone={jobStatusTone[j.status]} dot>
              {j.status === 'RUNNING' && j.pauseRequested ? 'Pausing…' : titleCase(j.status)}
            </Badge>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm text-zinc-200">{jobName(j)}</div>
              <div className="flex flex-wrap gap-x-3 text-2xs text-zinc-500">
                <Link to={`/projects/${j.project.id}`} className="hover:text-zinc-300">
                  {j.project.name}
                </Link>
                {j.worker && <span>by {j.worker.name}</span>}
                {j.branchName && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <GitBranch className="h-3 w-3" /> {j.branchName}
                  </span>
                )}
                <span>started {timeAgo(j.startedAt)}</span>
                {j.attempts > 1 && <span className="text-amber-300">attempt {j.attempts}</span>}
              </div>
            </div>
            <div className="flex gap-2">
              {j.status === 'RUNNING' && !j.pauseRequested && (
                <Button size="sm" onClick={() => run.mutate(() => jobsApi.pause(j.id))}>
                  <Pause className="h-3.5 w-3.5" /> Pause
                </Button>
              )}
              {(j.status === 'PAUSED' || j.pauseRequested) && (
                <Button size="sm" variant="primary" onClick={() => run.mutate(() => jobsApi.resume(j.id))}>
                  <Play className="h-3.5 w-3.5" /> Resume
                </Button>
              )}
              {!j.cancelRequested && (
                <Button size="sm" variant="ghost" className="text-rose-400 hover:text-rose-300" onClick={() => run.mutate(() => jobsApi.cancel(j.id))}>
                  <Square className="h-3.5 w-3.5" /> Stop
                </Button>
              )}
            </div>
          </div>
        ))}
      </Card>

      <Card title="Queue" bodyClassName="divide-y divide-line">
        {waiting.length === 0 && <EmptyState title="The queue is empty" description="Queue a build, analysis, feature or bug fix from a project page." />}
        {waiting.map(({ job: j, position, eligibleSessions }) => (
          <div key={j.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="w-6 shrink-0 text-right font-mono text-xs text-zinc-500">#{position}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-200">
                <span className="truncate">{jobName(j)}</span>
                {j.priority === 'HIGH' && <Badge tone="amber">Next</Badge>}
                {j.recoveryNote && <Badge tone="amber">Recovered</Badge>}
              </div>
              <div className="flex flex-wrap gap-x-3 text-2xs text-zinc-500">
                <Link to={`/projects/${j.project.id}`} className="hover:text-zinc-300">
                  {j.project.name}
                </Link>
                <span>queued {timeAgo(j.createdAt)}</span>
                <span className={eligibleSessions === 0 ? 'text-amber-300' : ''}>
                  {eligibleSessions === 0 ? 'no idle session can take it yet' : `${eligibleSessions} idle ${eligibleSessions === 1 ? 'session' : 'sessions'} can take it`}
                </span>
              </div>
            </div>
            <div className="flex gap-2">
              {j.priority === 'HIGH' ? (
                <Button size="sm" variant="ghost" onClick={() => run.mutate(() => jobsApi.prioritize(j.id, 'NORMAL'))}>
                  Normal order
                </Button>
              ) : (
                <Button size="sm" onClick={() => run.mutate(() => jobsApi.prioritize(j.id, 'HIGH'))} disabled={position === 1 && waiting.length === 1}>
                  <ArrowUpToLine className="h-3.5 w-3.5" /> Run next
                </Button>
              )}
              <Button size="sm" variant="ghost" className="text-rose-400 hover:text-rose-300" onClick={() => run.mutate(() => jobsApi.cancel(j.id))}>
                <Square className="h-3.5 w-3.5" /> Cancel
              </Button>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="card px-4 py-4">
      <div className="text-xs font-medium text-zinc-400">{label}</div>
      <div className={`mt-1.5 text-3xl font-semibold tabular-nums tracking-tight ${warn ? 'text-amber-400' : 'text-zinc-100'}`}>{value}</div>
    </div>
  );
}

function SessionRow({ worker: w, projects, onPin, onRemove }: { worker: Worker; projects: { id: string; name: string }[]; onPin: (projectId: string | null) => void; onRemove: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className={`h-2 w-2 shrink-0 rounded-full ${w.online ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm text-zinc-200">
          {w.name}
          <Badge>{w.kind === 'kiro-cli' ? 'Kiro CLI' : 'Kiro IDE'}</Badge>
        </div>
        <div className="truncate text-2xs text-zinc-500" title={w.workspacePath}>
          {w.workspacePath || 'no workspace'} · seen {timeAgo(w.lastSeenAt)}
        </div>
      </div>
      {w.currentJob ? <Badge tone="blue">Working on {w.currentJob.project.name}</Badge> : <Badge>{w.online ? 'Idle' : 'Offline'}</Badge>}
      <Select value={w.projectId ?? ''} onChange={(e) => onPin(e.target.value || null)} className="w-48" aria-label={`Project for ${w.name}`} title="Pin this session to one project. It then only takes that project's jobs.">
        <option value="">Any project</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            Only {p.name}
          </option>
        ))}
      </Select>
      {!w.online && !w.currentJob && (
        <button onClick={onRemove} className="rounded p-1 text-zinc-500 hover:text-rose-400" aria-label="Remove session">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
