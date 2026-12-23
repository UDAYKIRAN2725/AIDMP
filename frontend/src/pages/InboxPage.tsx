import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, GitPullRequest, HelpCircle, KeyRound, ListChecks, Split, XCircle } from 'lucide-react';
import type { ApprovalRequest, ApprovalType, PlanPayload, PlanTask } from '@aidmp/shared';
import { PlanEditor, planError, readPlan } from '../components/PlanEditor';
import { approvalsApi } from '../api/endpoints';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, Loading, PageHeader, Tabs } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { useProjectScope } from '../context/ProjectContext';
import { cn, formatDateTime, timeAgo, titleCase } from '../lib/format';
import type { Tone } from '../lib/status';

const typeMeta: Record<ApprovalType, { label: string; icon: typeof Bot; tone: Tone }> = {
  PLAN_APPROVAL: { label: 'Plan approval', icon: ListChecks, tone: 'violet' },
  DECISION: { label: 'Decision', icon: Split, tone: 'amber' },
  QUESTION: { label: 'Question', icon: HelpCircle, tone: 'blue' },
  ACCESS_REQUEST: { label: 'Access request', icon: KeyRound, tone: 'cyan' },
  PUSH_APPROVAL: { label: 'Push approval', icon: GitPullRequest, tone: 'green' },
};

const statusTone: Record<ApprovalRequest['status'], Tone> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red', ANSWERED: 'blue', CANCELLED: 'gray' };

export function InboxPage() {
  const { projectId } = useProjectScope();
  const [tab, setTab] = useState<'PENDING' | 'ALL'>('PENDING');
  const [params] = useSearchParams();
  const focusId = params.get('id');

  const q = { projectId, status: tab === 'PENDING' ? 'PENDING' : undefined };
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['approvals', q], queryFn: () => approvalsApi.list(q), refetchInterval: 5_000 });

  return (
    <div>
      <PageHeader
        title="Inbox"
        description="Checkpoints raised by agents. Development waits here until you approve, reject or answer."
        actions={<Tabs value={tab} onChange={setTab} options={[{ value: 'PENDING', label: 'Pending' }, { value: 'ALL', label: 'All' }]} />}
      />
      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState title={tab === 'PENDING' ? 'Nothing needs your input' : 'No requests yet'} description="When an agent needs an approval, a decision or access, it appears here." />
      ) : (
        <div className="space-y-3">
          {data.map((a) => (
            <ApprovalCard key={a.id} approval={a} focused={a.id === focusId} />
          ))}
        </div>
      )}
    </div>
  );
}

function ApprovalCard({ approval: a, focused }: { approval: ApprovalRequest; focused: boolean }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [response, setResponse] = useState('');
  // A structured plan can be edited before approval. A free-text plan is approved or rejected as is.
  const [plan, setPlan] = useState<PlanTask[] | null>(() => (a.type === 'PLAN_APPROVAL' && a.status === 'PENDING' ? readPlan(a.payload) : null));
  const planProblem = plan ? planError(plan) : null;
  const createdTasks = ((a.payload as PlanPayload | null)?.createdTasks ?? []);
  const { setProjectId } = useProjectScope();
  const ref = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const meta = typeMeta[a.type];
  const Icon = meta.icon;
  const pending = a.status === 'PENDING';
  const options = a.options ?? [];

  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center' });
  }, [focused]);

  const respond = useMutation({
    mutationFn: (status: 'APPROVED' | 'REJECTED' | 'ANSWERED') => approvalsApi.respond(a.id, { status, choice, response: response.trim() || null, payload: status === 'APPROVED' && plan ? { tasks: plan } : undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['approvals'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['project'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Response sent to the agent');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const needsAnswer = a.type === 'QUESTION' || (a.type === 'DECISION' && options.length > 0);

  return (
    <div ref={ref} className={cn('card p-4', focused && 'border-accent/60', !pending && 'opacity-80')}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2">
          <Icon className="h-4 w-4 text-zinc-300" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={meta.tone}>{meta.label}</Badge>
            <Badge tone={statusTone[a.status]} dot>
              {titleCase(a.status)}
            </Badge>
            <span className="text-2xs text-zinc-500">{timeAgo(a.createdAt)}</span>
          </div>
          <h3 className="mt-1.5 text-sm font-medium text-zinc-100">{a.title}</h3>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-2xs text-zinc-500">
            <Link to={`/projects/${a.project.id}`} className="hover:text-zinc-300">{a.project.name}</Link>
            {a.agent && <Link to={`/agents/${a.agent.id}`} className="hover:text-zinc-300">agent {a.agent.name}</Link>}
            {a.task && <span>task #{a.task.number} {a.task.title}</span>}
          </div>
        </div>
      </div>

      {a.description && <p className="mt-3 whitespace-pre-wrap rounded-md border border-line bg-surface-0 p-3 text-sm leading-relaxed text-zinc-300">{a.description}</p>}

      {a.type === 'ACCESS_REQUEST' && pending && (
        <p className="mt-3 flex items-start gap-2 rounded-md border border-cyan-500/20 bg-cyan-500/5 px-3 py-2 text-xs text-cyan-200">
          <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Put secrets in the project's local .env file, not in this form. Mark as done once the access is in place.
        </p>
      )}

      {pending ? (
        <div className="mt-4 space-y-3">
          {plan && <PlanEditor value={plan} onChange={setPlan} />}
          {options.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {options.map((o) => (
                <button
                  key={o}
                  onClick={() => setChoice((c) => (c === o ? null : o))}
                  className={cn('rounded-md border px-3 py-1.5 text-xs transition-colors', choice === o ? 'border-accent bg-accent-muted text-zinc-100' : 'border-line bg-surface-2 text-zinc-300 hover:border-line-strong')}
                >
                  {o}
                </button>
              ))}
            </div>
          )}
          <textarea
            value={response}
            onChange={(e) => setResponse(e.target.value)}
            placeholder={a.type === 'QUESTION' ? 'Your answer…' : 'Optional note or instructions for the agent…'}
            className="input min-h-[64px]"
          />
          {planProblem && <p className="text-right text-xs text-rose-300">{planProblem}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {needsAnswer ? (
              <Button variant="primary" loading={respond.isPending} disabled={!choice && !response.trim()} onClick={() => respond.mutate('ANSWERED')}>
                Send answer
              </Button>
            ) : (
              <>
                <Button variant="secondary" loading={respond.isPending} onClick={() => respond.mutate('REJECTED')}>
                  <XCircle className="h-4 w-4 text-rose-400" /> {a.type === 'ACCESS_REQUEST' ? "Can't provide" : 'Reject'}
                </Button>
                <Button variant="primary" loading={respond.isPending} disabled={!!planProblem} title={planProblem ?? undefined} onClick={() => respond.mutate('APPROVED')}>
                  <CheckCircle2 className="h-4 w-4" /> {a.type === 'ACCESS_REQUEST' ? 'Done' : plan ? 'Approve and create tasks' : 'Approve'}
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-3 text-xs text-zinc-400">
          {a.choice && <div>Choice: <span className="text-zinc-200">{a.choice}</span></div>}
          {createdTasks.length > 0 && (
            <div className="mb-1">
              <span className="text-zinc-200">{createdTasks.length} tasks created from the approved plan:</span> <span className="font-mono text-2xs text-zinc-500">{createdTasks.map((c) => `#${c.number}`).join(', ')}</span>
              {' '}<Link to="/tasks" onClick={() => setProjectId(a.project.id)} className="text-accent hover:underline">View tasks</Link>
            </div>
          )}
          {a.response && <div className="whitespace-pre-wrap">Response: <span className="text-zinc-200">{a.response}</span></div>}
          <div className="text-2xs text-zinc-500">
            {a.respondedBy ? `by ${a.respondedBy} · ` : ''}
            {formatDateTime(a.respondedAt)}
          </div>
        </div>
      )}
    </div>
  );
}
