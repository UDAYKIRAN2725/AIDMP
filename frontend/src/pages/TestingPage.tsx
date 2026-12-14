import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, ChevronRight, FlaskConical, Percent, Trash2, XCircle } from 'lucide-react';
import { SEVERITIES, type ErrorLog } from '@aidmp/shared';
import { errorsApi, testsApi } from '../api/endpoints';
import { useProjectScope } from '../context/ProjectContext';
import { Badge, StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Card, EmptyState, ErrorState, Loading, PageHeader, ProgressBar, Select, StatCard } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { formatDuration, shortSha, timeAgo, titleCase } from '../lib/format';
import { severityTone, testStatusTone } from '../lib/status';

export function TestingPage() {
  const { projectId } = useProjectScope();
  const [severity, setSeverity] = useState('');
  const [resolved, setResolved] = useState<'open' | 'resolved' | 'all'>('open');
  const [toDelete, setToDelete] = useState<ErrorLog | null>(null);
  const qc = useQueryClient();
  const toast = useToast();

  const summary = useQuery({ queryKey: ['tests', 'summary', projectId], queryFn: () => testsApi.summary(projectId) });
  const runs = useQuery({ queryKey: ['tests', 'runs', projectId], queryFn: () => testsApi.executions({ projectId, limit: 25 }) });
  const errQ = { projectId, severity: severity || undefined, resolved: resolved === 'all' ? undefined : resolved === 'resolved' };
  const errors = useQuery({ queryKey: ['errors', errQ], queryFn: () => errorsApi.list(errQ) });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['errors'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };
  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: { resolved?: boolean; severity?: string } }) => errorsApi.update(id, input),
    onSuccess: (e) => { invalidate(); toast.success(e.resolved ? 'Error marked resolved' : 'Error updated'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => errorsApi.remove(id),
    onSuccess: () => { invalidate(); setToDelete(null); toast.success('Error log deleted'); },
  });

  if (summary.isLoading) return <Loading />;
  if (summary.error || !summary.data) return <ErrorState error={summary.error} onRetry={summary.refetch} />;
  const s = summary.data;

  return (
    <div className="space-y-6">
      <PageHeader title="Testing & Errors" description="Test execution results and error logs linked to tasks and commits." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total tests" value={s.totalTests.toLocaleString()} hint={`${s.executions} executions`} icon={<FlaskConical className="h-4 w-4" />} />
        <StatCard label="Passed" value={s.passedTests.toLocaleString()} icon={<CheckCircle2 className="h-4 w-4" />} tone="text-emerald-400" />
        <StatCard label="Failed" value={s.failedTests.toLocaleString()} icon={<XCircle className="h-4 w-4" />} tone="text-rose-400" />
        <StatCard
          label="Success rate"
          value={`${s.successRate}%`}
          icon={<Percent className="h-4 w-4" />}
          hint={<ProgressBar value={s.successRate} className="mt-1" tone={s.successRate >= 90 ? 'bg-emerald-400' : 'bg-amber-400'} />}
        />
      </div>

      <Card title="Recent test executions" bodyClassName="overflow-x-auto">
        {runs.isLoading ? (
          <Loading />
        ) : !runs.data?.length ? (
          <EmptyState title="No test executions" />
        ) : (
          <table className="w-full min-w-[860px]">
            <thead className="border-b border-line">
              <tr>
                <th className="th">Suite</th>
                <th className="th">Project</th>
                <th className="th">Status</th>
                <th className="th">Results</th>
                <th className="th">Task</th>
                <th className="th">Commit</th>
                <th className="th">Duration</th>
                <th className="th">Executed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {runs.data.map((r) => (
                <tr key={r.id} className="hover:bg-surface-2">
                  <td className="td text-zinc-200">{r.suiteName}</td>
                  <td className="td text-xs text-zinc-400">{r.project.name}</td>
                  <td className="td"><StatusBadge value={r.status} tones={testStatusTone} /></td>
                  <td className="td text-xs tabular-nums">
                    <span className="text-emerald-400">{r.passedTests}</span>
                    <span className="text-zinc-600"> / </span>
                    <span className={r.failedTests ? 'text-rose-400' : 'text-zinc-500'}>{r.failedTests}</span>
                    <span className="text-zinc-600"> of {r.totalTests}</span>
                  </td>
                  <td className="td max-w-[200px] truncate text-xs text-zinc-400">{r.task ? `#${r.task.number} ${r.task.title}` : '—'}</td>
                  <td className="td font-mono text-2xs text-zinc-500">{shortSha(r.commitSha)}</td>
                  <td className="td text-xs tabular-nums text-zinc-400">{formatDuration(r.durationMs)}</td>
                  <td className="td text-xs text-zinc-500">{timeAgo(r.executedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card
        title="Error logs"
        bodyClassName="divide-y divide-line"
        action={
          <div className="flex gap-2">
            <Select value={severity} onChange={(e) => setSeverity(e.target.value)} className="h-7 w-32 text-xs" aria-label="Severity filter">
              <option value="">All severities</option>
              {SEVERITIES.map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}
            </Select>
            <Select value={resolved} onChange={(e) => setResolved(e.target.value as typeof resolved)} className="h-7 w-28 text-xs" aria-label="Resolution filter">
              <option value="open">Open</option>
              <option value="resolved">Resolved</option>
              <option value="all">All</option>
            </Select>
          </div>
        }
      >
        {errors.isLoading && <Loading />}
        {errors.data?.length === 0 && <EmptyState title="No errors" description="No error logs match the current filters." />}
        {errors.data?.map((e) => (
          <ErrorRow key={e.id} error={e} onToggle={() => update.mutate({ id: e.id, input: { resolved: !e.resolved } })} onDelete={() => setToDelete(e)} />
        ))}
      </Card>

      <ConfirmDialog open={!!toDelete} title="Delete error log" message="Delete this error log entry?" loading={remove.isPending} onConfirm={() => toDelete && remove.mutate(toDelete.id)} onClose={() => setToDelete(null)} />
    </div>
  );
}

function ErrorRow({ error: e, onToggle, onDelete }: { error: ErrorLog; onToggle: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="group">
      <div className="flex items-start gap-3 px-4 py-3">
        <button onClick={() => setOpen((o) => !o)} className="mt-0.5 text-zinc-500 hover:text-zinc-300" aria-label="Toggle stack trace">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={e.severity} tones={severityTone} />
            <span className="text-sm text-zinc-200">{e.message}</span>
            {e.resolved && <Badge tone="green">Resolved</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-2xs text-zinc-500">
            <span>{e.project.name}</span>
            <span>source: {e.source}</span>
            {e.task && <span>task #{e.task.number} {e.task.title}</span>}
            {e.commitSha && <span>commit <span className="font-mono">{shortSha(e.commitSha)}</span></span>}
            {e.agent && <span>agent {e.agent.name}</span>}
            <span>{timeAgo(e.createdAt)}</span>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={onToggle}>{e.resolved ? 'Reopen' : 'Resolve'}</Button>
        <button onClick={onDelete} className="rounded p-1.5 text-zinc-600 opacity-0 hover:text-rose-400 group-hover:opacity-100" aria-label="Delete error">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {open && (
        <pre className="mx-4 mb-3 overflow-x-auto rounded-md border border-line bg-surface-0 p-3 font-mono text-2xs text-zinc-400">{e.stackTrace || 'No stack trace'}</pre>
      )}
    </div>
  );
}
