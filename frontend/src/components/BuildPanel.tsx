import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Pause, Play, PlugZap, RotateCcw, Rocket, Square } from 'lucide-react';
import type { Job, ProjectDetail } from '@aidmp/shared';
import { jobsApi, workersApi } from '../api/endpoints';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Modal } from './ui/Modal';
import { Card, Field } from './ui/Misc';
import { useToast } from './ui/Toast';
import { cn, formatDateTime, timeAgo, titleCase } from '../lib/format';
import { jobStatusTone } from '../lib/status';

const CONNECT_PROMPT = 'aidmp connect';

function jobLabel(j: Job) {
  if (j.status === 'RUNNING' && j.cancelRequested) return 'Stopping…';
  if (j.status === 'RUNNING' && j.pauseRequested) return 'Pausing…';
  return titleCase(j.status);
}

/** Controls the agent from the UI: start, pause, resume and stop a project build, and see which agent session is connected. */
export function BuildPanel({ project }: { project: ProjectDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [starting, setStarting] = useState(false);
  const [instructions, setInstructions] = useState('');
  const [confirmStop, setConfirmStop] = useState(false);
  const [copied, setCopied] = useState(false);

  const jobs = useQuery({ queryKey: ['jobs', project.id], queryFn: () => jobsApi.list({ projectId: project.id, limit: 6 }), refetchInterval: 3_000 });
  const workers = useQuery({ queryKey: ['workers'], queryFn: workersApi.list, refetchInterval: 5_000 });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['jobs'] });
    qc.invalidateQueries({ queryKey: ['workers'] });
    qc.invalidateQueries({ queryKey: ['project', project.id] });
  };
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const start = useMutation({
    mutationFn: () => jobsApi.start(project.id, instructions.trim()),
    onSuccess: () => {
      refresh();
      setStarting(false);
      setInstructions('');
      toast.success('Build queued. The connected Kiro session will pick it up.');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const all = jobs.data ?? [];
  const active = all.find((j) => ['QUEUED', 'RUNNING', 'PAUSED'].includes(j.status));
  const history = all.filter((j) => j !== active).slice(0, 4);
  const online = (workers.data ?? []).filter((w) => w.online);
  const hasSow = project.documents.length > 0;
  const workerGone = !!active?.worker && !active.worker.online && active.status !== 'QUEUED';

  const copy = async () => {
    await navigator.clipboard.writeText(CONNECT_PROMPT).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Card
      title="Agent build"
      action={
        !active && (
          <Button variant="primary" size="sm" disabled={!hasSow} title={hasSow ? undefined : 'Upload the SOW first'} onClick={() => setStarting(true)}>
            <Rocket className="h-3.5 w-3.5" /> Start build
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {/* Which agent sessions are connected */}
        {online.length > 0 ? (
          <div className="space-y-1.5">
            {online.map((w) => (
              <div key={w.id} className="flex items-center gap-2 text-xs">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                <span className="font-medium text-zinc-200">{w.name}</span>
                <span className="truncate text-zinc-500" title={w.workspacePath}>
                  {w.workspacePath || 'no workspace'}
                </span>
                <span className="ml-auto shrink-0 text-2xs text-zinc-500">seen {timeAgo(w.lastSeenAt)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-md border border-line bg-surface-0 p-3 text-xs text-zinc-400">
            <div className="flex items-center gap-2 font-medium text-zinc-300">
              <PlugZap className="h-3.5 w-3.5 text-amber-400" /> No Kiro session connected
            </div>
            <p className="mt-1.5">In Kiro, open the folder where the code should live and send this message. Then start the build here.</p>
            <button onClick={copy} className="mt-2 inline-flex items-center gap-2 rounded border border-line bg-surface-2 px-2 py-1 font-mono text-xs text-zinc-200 hover:border-line-strong">
              {CONNECT_PROMPT} {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3 text-zinc-500" />}
            </button>
          </div>
        )}

        {/* Current job */}
        {active ? (
          <div className="rounded-md border border-line bg-surface-2 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={jobStatusTone[active.status]} dot>
                {jobLabel(active)}
              </Badge>
              <span className="text-xs text-zinc-400">
                {active.status === 'QUEUED' ? `Queued ${timeAgo(active.createdAt)}. Waiting for a Kiro session.` : `Started ${timeAgo(active.startedAt)} by ${active.worker?.name ?? 'an agent'}`}
              </span>
            </div>
            {active.instructions && <p className="mt-2 text-xs text-zinc-400">Note: {active.instructions}</p>}
            {workerGone && <p className="mt-2 text-xs text-amber-300">The agent session went offline. Reopen Kiro and send the connect message, or requeue the build for another session.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {active.status === 'RUNNING' && !active.pauseRequested && !active.cancelRequested && (
                <Button size="sm" loading={act.isPending} onClick={() => act.mutate(() => jobsApi.pause(active.id))}>
                  <Pause className="h-3.5 w-3.5" /> Pause
                </Button>
              )}
              {(active.status === 'PAUSED' || (active.status === 'RUNNING' && active.pauseRequested)) && (
                <Button size="sm" variant="primary" loading={act.isPending} onClick={() => act.mutate(() => jobsApi.resume(active.id))}>
                  <Play className="h-3.5 w-3.5" /> Resume
                </Button>
              )}
              {workerGone && (
                <Button size="sm" loading={act.isPending} onClick={() => act.mutate(() => jobsApi.requeue(active.id))}>
                  <RotateCcw className="h-3.5 w-3.5" /> Requeue
                </Button>
              )}
              {!active.cancelRequested && (
                <Button size="sm" variant="ghost" className="text-rose-400 hover:text-rose-300" onClick={() => setConfirmStop(true)}>
                  <Square className="h-3.5 w-3.5" /> {active.status === 'QUEUED' ? 'Cancel' : 'Stop'}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-zinc-500">
            {hasSow ? 'Ready. Start a build and the connected Kiro session plans the work from the SOW, then asks you to approve the plan in the Inbox.' : 'Upload the SOW to this project to enable builds.'}
          </p>
        )}

        {history.length > 0 && (
          <div>
            <div className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-zinc-500">Previous builds</div>
            <div className="divide-y divide-line rounded-md border border-line">
              {history.map((j) => (
                <div key={j.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                  <Badge tone={jobStatusTone[j.status]} dot>
                    {titleCase(j.status)}
                  </Badge>
                  <span className={cn('min-w-0 flex-1 truncate', j.summary ? 'text-zinc-400' : 'text-zinc-600')}>{j.summary ?? 'No summary'}</span>
                  <span className="shrink-0 text-2xs text-zinc-500">{formatDateTime(j.finishedAt ?? j.createdAt)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <Modal
        open={starting}
        onClose={() => setStarting(false)}
        title="Start build"
        description="The agent reads the SOW, proposes a task plan, and waits for your approval before it writes any code."
        footer={
          <>
            <Button variant="ghost" onClick={() => setStarting(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={start.isPending} onClick={() => start.mutate()}>
              <Rocket className="h-4 w-4" /> Queue build
            </Button>
          </>
        }
      >
        <Field label="Notes for the agent (optional)" hint="For example the preferred stack, conventions to follow, or things to avoid.">
          <textarea className="input min-h-[96px]" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={5000} />
        </Field>
        {online.length === 0 && <p className="mt-3 text-xs text-amber-300">No Kiro session is connected yet. The build waits in the queue until you send “{CONNECT_PROMPT}” in Kiro.</p>}
      </Modal>
      <ConfirmDialog
        open={confirmStop}
        title={active?.status === 'QUEUED' ? 'Cancel build' : 'Stop build'}
        message={active?.status === 'QUEUED' ? 'Remove this build from the queue?' : 'The agent stops at its next checkpoint. Work already done is kept in the repository.'}
        confirmLabel={active?.status === 'QUEUED' ? 'Cancel build' : 'Stop build'}
        loading={act.isPending}
        onConfirm={() => {
          if (active) act.mutate(() => jobsApi.cancel(active.id), { onSuccess: () => setConfirmStop(false) });
        }}
        onClose={() => setConfirmStop(false)}
      />
    </Card>
  );
}
