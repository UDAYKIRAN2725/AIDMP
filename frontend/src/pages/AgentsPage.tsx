import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Plus } from 'lucide-react';
import { AGENT_STATUSES, AGENT_TYPES } from '@aidmp/shared';
import { agentsApi, projectsApi } from '../api/endpoints';
import { StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { EmptyState, ErrorState, Field, Loading, PageHeader, Select, StatCard } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { useProjectScope } from '../context/ProjectContext';
import { formatDuration, timeAgo, titleCase } from '../lib/format';
import { agentStatusTone } from '../lib/status';

export function AgentsPage() {
  const { projectId } = useProjectScope();
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [creating, setCreating] = useState(false);

  const q = { projectId, status: status || undefined, type: type || undefined };
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['agents', q], queryFn: () => agentsApi.list(q), refetchInterval: 15_000 });
  const count = (s: string) => data?.filter((a) => a.status === s).length ?? 0;

  return (
    <div>
      <PageHeader
        title="AI Agents"
        description="Monitor coding agents. Phase 1 uses mock agents; execution adapters are integrated in a later phase."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> Register agent
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {AGENT_STATUSES.map((s) => (
          <StatCard key={s} label={titleCase(s)} value={count(s)} />
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36" aria-label="Status filter">
          <option value="">All statuses</option>
          {AGENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </Select>
        <Select value={type} onChange={(e) => setType(e.target.value)} className="w-36" aria-label="Type filter">
          <option value="">All types</option>
          {AGENT_TYPES.map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState title="No agents found" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="border-b border-line">
              <tr>
                <th className="th">Agent</th>
                <th className="th">Type</th>
                <th className="th">Project</th>
                <th className="th">Current task</th>
                <th className="th">Status</th>
                <th className="th">Last activity</th>
                <th className="th text-right">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.map((a) => (
                <tr key={a.id} className="hover:bg-surface-2">
                  <td className="td">
                    <Link to={`/agents/${a.id}`} className="flex items-center gap-2.5 font-medium text-zinc-100 hover:text-accent">
                      <span className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface-2">
                        <Bot className="h-3.5 w-3.5 text-zinc-400" />
                      </span>
                      <span>
                        {a.name}
                        <span className="block text-2xs font-normal text-zinc-500">{a.runtime}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="td text-zinc-400">{titleCase(a.type)}</td>
                  <td className="td text-zinc-400">{a.project ? <Link to={`/projects/${a.project.id}`} className="hover:text-zinc-200">{a.project.name}</Link> : '—'}</td>
                  <td className="td max-w-[260px] truncate text-zinc-300">{a.currentTask ? <><span className="font-mono text-2xs text-zinc-500">#{a.currentTask.number}</span> {a.currentTask.title}</> : <span className="text-zinc-600">—</span>}</td>
                  <td className="td">
                    <StatusBadge value={a.status} tones={agentStatusTone} />
                  </td>
                  <td className="td text-zinc-400">{timeAgo(a.lastActivityAt)}</td>
                  <td className="td text-right tabular-nums text-zinc-400">{formatDuration(a.executionDurationMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && <AgentFormModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function AgentFormModal({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ name: '', type: 'DEVELOPER', runtime: 'mock', projectId: '', description: '' });
  const [err, setErr] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const { data: projects } = useQuery({ queryKey: ['projects', {}], queryFn: () => projectsApi.list() });
  const create = useMutation({
    mutationFn: () => agentsApi.create({ ...form, projectId: form.projectId || null }),
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: ['agents'] });
      toast.success(`Agent ${a.name} registered`);
      onClose();
    },
    onError: (e: Error) => setErr(e.message),
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Modal
      open
      onClose={onClose}
      title="Register agent"
      description="Registers a mock agent record. Real execution runtimes plug in later."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={create.isPending} disabled={!form.name.trim()} onClick={() => create.mutate()}>Register</Button>
        </>
      }
    >
      <div className="space-y-4">
        {err && <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{err}</div>}
        <Field label="Name *">
          <input className="input" value={form.name} onChange={set('name')} autoFocus maxLength={80} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <select className="input" value={form.type} onChange={set('type')}>
              {AGENT_TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
            </select>
          </Field>
          <Field label="Runtime" hint="Provider-neutral label, e.g. mock, kiro">
            <input className="input" value={form.runtime} onChange={set('runtime')} maxLength={50} />
          </Field>
        </div>
        <Field label="Assigned project">
          <select className="input" value={form.projectId} onChange={set('projectId')}>
            <option value="">None</option>
            {projects?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="Description">
          <textarea className="input min-h-[70px]" value={form.description} onChange={set('description')} />
        </Field>
      </div>
    </Modal>
  );
}
