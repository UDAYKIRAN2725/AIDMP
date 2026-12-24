import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { miscApi, workersApi } from '../api/endpoints';
import { Badge } from '../components/ui/Badge';
import { Card, PageHeader } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { timeAgo } from '../lib/format';

const integrations = [
  { name: 'Coding agent runtimes', detail: 'Kiro and other agent adapters via the AgentRunner interface', status: 'Planned' },
  { name: 'GitHub / GitLab', detail: 'Replace the mock Git provider with an API-backed client', status: 'Planned' },
  { name: 'SOW analysis', detail: 'Generate tasks from uploaded SOW documents', status: 'Planned' },
  { name: 'Real-time updates', detail: 'WebSocket gateway on the existing event bus', status: 'Planned' },
  { name: 'Docker execution', detail: 'Isolated project builds and test runs', status: 'Planned' },
];

export function SettingsPage() {
  const { data: user } = useQuery({ queryKey: ['me'], queryFn: miscApi.me, staleTime: Infinity });
  const { data: health, isError } = useQuery({ queryKey: ['health'], queryFn: miscApi.health, refetchInterval: 30_000 });

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Profile, system status and upcoming integrations." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Profile">
          <dl className="space-y-3 text-sm">
            <Row label="Name">{user?.name ?? '—'}</Row>
            <Row label="Email">{user?.email ?? '—'}</Row>
            <Row label="Role">{user?.role ?? '—'}</Row>
            <p className="pt-2 text-2xs text-zinc-500">Authentication is not enabled in this phase; all actions run as the demo user.</p>
          </dl>
        </Card>
        <Card title="System">
          <dl className="space-y-3 text-sm">
            <Row label="API">{isError ? <Badge tone="red" dot>Unreachable</Badge> : health ? <Badge tone="green" dot>Healthy</Badge> : '…'}</Row>
            <Row label="Theme">Green &amp; white</Row>
            <Row label="Agent mode"><Badge tone="amber">Mock</Badge></Row>
          </dl>
        </Card>
      </div>
      <AgentSessions />

      <Card title="Integrations" bodyClassName="divide-y divide-line">
        {integrations.map((i) => (
          <div key={i.name} className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <div className="text-sm text-zinc-200">{i.name}</div>
              <div className="text-2xs text-zinc-500">{i.detail}</div>
            </div>
            <Badge>{i.status}</Badge>
          </div>
        ))}
      </Card>
    </div>
  );
}

function AgentSessions() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['workers'], queryFn: workersApi.list, refetchInterval: 5_000 });
  const remove = useMutation({
    mutationFn: (id: string) => workersApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workers'] }),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card title="Agent sessions" bodyClassName="divide-y divide-line">
      {!data?.length && <div className="px-4 py-6 text-center text-xs text-zinc-500">No Kiro session has connected yet. In Kiro, send “aidmp connect”.</div>}
      {data?.map((w) => (
        <div key={w.id} className="flex items-center gap-3 px-4 py-3">
          <span className={`h-2 w-2 shrink-0 rounded-full ${w.online ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
          <div className="min-w-0 flex-1">
            <div className="text-sm text-zinc-200">{w.name}</div>
            <div className="truncate text-2xs text-zinc-500" title={w.workspacePath}>
              {w.workspacePath || 'no workspace'} · seen {timeAgo(w.lastSeenAt)}
            </div>
          </div>
          {w.currentJob ? <Badge tone="blue">Working on {w.currentJob.project.name}</Badge> : <Badge>{w.online ? 'Idle' : 'Offline'}</Badge>}
          {!w.online && !w.currentJob && (
            <button onClick={() => remove.mutate(w.id)} className="rounded p-1 text-zinc-500 hover:text-rose-400" aria-label="Remove session">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ))}
    </Card>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="text-zinc-200">{children}</dd>
    </div>
  );
}
