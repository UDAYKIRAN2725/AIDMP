import { useQuery } from '@tanstack/react-query';
import { miscApi } from '../api/endpoints';
import { Badge } from '../components/ui/Badge';
import { Card, PageHeader } from '../components/ui/Misc';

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
            <Row label="Theme">Dark</Row>
            <Row label="Agent mode"><Badge tone="amber">Mock</Badge></Row>
          </dl>
        </Card>
      </div>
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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="text-zinc-200">{children}</dd>
    </div>
  );
}
