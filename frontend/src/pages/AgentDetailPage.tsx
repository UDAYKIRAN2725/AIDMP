import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bot, ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { AGENT_STATUSES, type AgentExecution } from '@aidmp/shared';
import { agentsApi } from '../api/endpoints';
import { StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Card, EmptyState, ErrorState, Loading, StatCard } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { cn, formatDateTime, formatDuration, timeAgo, titleCase } from '../lib/format';
import { agentStatusTone } from '../lib/status';

export function AgentDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const { data: a, isLoading, error, refetch } = useQuery({ queryKey: ['agent', id], queryFn: () => agentsApi.get(id), refetchInterval: 15_000 });

  const update = useMutation({
    mutationFn: (status: string) => agentsApi.update(id, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agent', id] });
      qc.invalidateQueries({ queryKey: ['agents'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Agent status updated');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => agentsApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agents'] });
      toast.success('Agent removed');
      navigate('/agents');
    },
  });

  if (isLoading) return <Loading />;
  if (error || !a) return <ErrorState error={error} onRetry={refetch} />;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/agents" className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-300">
          <ArrowLeft className="h-3.5 w-3.5" /> AI Agents
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface-2">
              <Bot className="h-5 w-5 text-zinc-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold text-zinc-100">{a.name}</h1>
                <StatusBadge value={a.status} tones={agentStatusTone} />
              </div>
              <p className="text-xs text-zinc-500">
                {titleCase(a.type)} agent · runtime <span className="font-mono">{a.runtime}</span>
                {a.project && (
                  <>
                    {' '}· <Link to={`/projects/${a.project.id}`} className="hover:text-zinc-300">{a.project.name}</Link>
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select aria-label="Set status" value={a.status} onChange={(e) => update.mutate(e.target.value)} className="input h-8 w-36 py-0" title="Mock control: set agent status">
              {AGENT_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </select>
            <Button variant="ghost" onClick={() => setConfirm(true)} aria-label="Remove agent">
              <Trash2 className="h-4 w-4 text-rose-400" />
            </Button>
          </div>
        </div>
        {a.description && <p className="mt-3 max-w-3xl text-sm text-zinc-400">{a.description}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Current task" value={<span className="text-base">{a.currentTask ? `#${a.currentTask.number}` : '—'}</span>} hint={a.currentTask?.title ?? 'Not working on a task'} />
        <StatCard label="Executions" value={a.stats.total} />
        <StatCard label="Completed" value={a.stats.completed} tone="text-emerald-400" />
        <StatCard label="Failed" value={a.stats.failed} hint={`Last activity ${timeAgo(a.lastActivityAt)}`} />
      </div>

      <Card title="Execution history" bodyClassName="divide-y divide-line">
        {a.executions.length === 0 && <EmptyState title="No executions yet" />}
        {a.executions.map((e, i) => (
          <ExecutionRow key={e.id} execution={e} defaultOpen={i === 0} />
        ))}
      </Card>

      <ConfirmDialog open={confirm} title="Remove agent" message={`Remove ${a.name}? Its tasks will become unassigned.`} loading={remove.isPending} onConfirm={() => remove.mutate()} onClose={() => setConfirm(false)} />
    </div>
  );
}

const levelColor = { info: 'text-zinc-400', warn: 'text-amber-400', error: 'text-rose-400' } as const;

function ExecutionRow({ execution: e, defaultOpen }: { execution: AgentExecution; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2">
        {open ? <ChevronDown className="h-4 w-4 text-zinc-500" /> : <ChevronRight className="h-4 w-4 text-zinc-500" />}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm text-zinc-200">{e.task ? <><span className="font-mono text-2xs text-zinc-500">#{e.task.number}</span> {e.task.title}</> : 'No task'}</div>
          <div className="text-2xs text-zinc-500">{e.summary}</div>
        </div>
        <span className="hidden text-2xs text-zinc-500 sm:block">{formatDateTime(e.startedAt)}</span>
        <span className="w-16 text-right text-2xs tabular-nums text-zinc-400">{formatDuration(e.durationMs)}</span>
        <StatusBadge value={e.status} tones={agentStatusTone} />
      </button>
      {open && (
        <pre className="mx-4 mb-3 max-h-72 overflow-auto rounded-md border border-line bg-surface-0 p-3 font-mono text-2xs leading-relaxed">
          {e.logs.length === 0 && <span className="text-zinc-600">No logs</span>}
          {e.logs.map((l, i) => (
            <div key={i} className="flex gap-3">
              <span className="shrink-0 text-zinc-600">{new Date(l.ts).toLocaleTimeString()}</span>
              <span className={cn('w-10 shrink-0 uppercase', levelColor[l.level])}>{l.level}</span>
              <span className="text-zinc-300">{l.message}</span>
            </div>
          ))}
        </pre>
      )}
    </div>
  );
}
