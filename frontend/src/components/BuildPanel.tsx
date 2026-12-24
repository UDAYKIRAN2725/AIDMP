import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bug, Check, Copy, ExternalLink, GitBranch, Lightbulb, Pause, Play, PlugZap, RotateCcw, Rocket, ScanSearch, Settings2, Square } from 'lucide-react';
import type { Job, JobType, ProjectDetail } from '@aidmp/shared';
import { jobsApi, projectsApi, queueApi, tasksApi, workersApi } from '../api/endpoints';
import { AgentSettingsModal } from './AgentSettingsModal';
import { NotesThread } from './NotesThread';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Modal } from './ui/Modal';
import { Card, Field, ProgressBar } from './ui/Misc';
import { useToast } from './ui/Toast';
import { cn, formatDateTime, timeAgo, titleCase } from '../lib/format';
import { jobStatusTone } from '../lib/status';

const CONNECT_PROMPT = 'aidmp connect';

const TYPE_LABEL: Record<JobType, string> = {
  BUILD_PROJECT: 'Project build',
  ANALYZE_REPO: 'Repository analysis',
  FEATURE: 'Feature',
  BUGFIX: 'Bug fix',
};

const MODAL: Record<JobType, { title: string; description: string; submit: string; notesLabel: string; notesHint: string }> = {
  BUILD_PROJECT: {
    title: 'Start build',
    description: 'The agent reads the SOW, proposes a task plan, and waits for your approval before it writes any code.',
    submit: 'Queue build',
    notesLabel: 'Notes for the agent (optional)',
    notesHint: 'For example the preferred stack, conventions to follow, or things to avoid.',
  },
  ANALYZE_REPO: {
    title: 'Analyze repository',
    description: 'The agent reads the code and saves a project profile: stack, structure, conventions and how to build and test. It changes no code.',
    submit: 'Queue analysis',
    notesLabel: 'What should it pay attention to? (optional)',
    notesHint: 'For example the area you plan to work on, or parts that are confusing.',
  },
  FEATURE: {
    title: 'New feature',
    description: 'The agent works on its own branch, proposes a plan for you to approve, builds and tests it, and asks before pushing.',
    submit: 'Queue feature',
    notesLabel: 'Description *',
    notesHint: 'What should it do? Include who it is for and how you will know it works.',
  },
  BUGFIX: {
    title: 'Report a bug',
    description: 'The agent works on its own branch, finds the cause, adds a test that reproduces it, fixes it, and asks before pushing.',
    submit: 'Queue bug fix',
    notesLabel: 'Description *',
    notesHint: 'What happens, what should happen instead, and how to reproduce it.',
  },
};

function jobLabel(j: Job) {
  if (j.status === 'RUNNING' && j.cancelRequested) return 'Stopping…';
  if (j.status === 'RUNNING' && j.pauseRequested) return 'Pausing…';
  return titleCase(j.status);
}

const ordinal = (n: number) => (n === 1 ? 'Next' : `#${n}`);

const jobName = (j: Job) => (j.title ? `${TYPE_LABEL[j.type]}: ${j.title}` : TYPE_LABEL[j.type]);

/** Link that opens a pull / merge request for a branch, for GitHub and GitLab repositories. */
function compareUrl(repoUrl: string | null, branch: string | null) {
  if (!repoUrl || !branch) return null;
  const base = repoUrl.replace(/\.git$/, '').replace(/\/$/, '');
  if (/github\.com/i.test(base)) return `${base}/compare/${encodeURIComponent(branch).replace(/%2F/g, '/')}?expand=1`;
  if (/gitlab/i.test(base)) return `${base}/-/merge_requests/new?merge_request[source_branch]=${encodeURIComponent(branch)}`;
  return null;
}

/** What the agent is doing right now: overall progress, the tasks in flight, and the latest activity. Refreshes every 3 seconds. */
function LiveView({ project }: { project: ProjectDetail }) {
  const working = useQuery({
    queryKey: ['live-tasks', project.id],
    queryFn: () => tasksApi.list({ projectId: project.id, status: 'IN_PROGRESS' }),
    refetchInterval: 3_000,
  });
  const activity = useQuery({
    queryKey: ['project-activity', project.id, 'live'],
    queryFn: () => projectsApi.activities(project.id, 6),
    refetchInterval: 3_000,
  });

  return (
    <div className="space-y-3 rounded-md border border-line bg-surface-0 p-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between text-2xs text-zinc-500">
          <span>
            {project.doneTaskCount}/{project.taskCount} tasks done
          </span>
          <span className="tabular-nums">{project.progress}%</span>
        </div>
        <ProgressBar value={project.progress} />
      </div>
      {(working.data?.length ?? 0) > 0 && (
        <div className="space-y-1">
          {working.data!.map((t) => (
            <div key={t.id} className="flex items-center gap-2 text-xs text-zinc-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" />
              <span className="font-mono text-2xs text-zinc-500">#{t.number}</span>
              <span className="truncate">{t.title}</span>
            </div>
          ))}
        </div>
      )}
      {(activity.data?.length ?? 0) > 0 && (
        <ul className="space-y-1 border-t border-line pt-2">
          {activity.data!.map((a) => (
            <li key={a.id} className="flex gap-2 text-2xs text-zinc-400">
              <span className="w-12 shrink-0 text-zinc-600">{timeAgo(a.createdAt)}</span>
              <span className="min-w-0 flex-1 truncate" title={a.message}>
                {a.message}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Controls the agent from the UI: start, pause, resume and stop work, and see which agent session is connected. */
export function BuildPanel({ project }: { project: ProjectDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [modal, setModal] = useState<JobType | null>(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmStop, setConfirmStop] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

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
    mutationFn: () => jobsApi.start(project.id, { type: modal!, title: title.trim(), instructions: notes.trim() }),
    onSuccess: () => {
      refresh();
      setModal(null);
      setTitle('');
      setNotes('');
      toast.success('Queued. The connected Kiro session will pick it up.');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const all = jobs.data ?? [];
  const active = all.find((j) => ['QUEUED', 'RUNNING', 'PAUSED'].includes(j.status));
  // Place in line, only fetched while this project's job is waiting.
  const queue = useQuery({ queryKey: ['queue'], queryFn: queueApi.get, refetchInterval: 4_000, enabled: active?.status === 'QUEUED' });
  const queueInfo = queue.data?.find((i) => i.job.id === active?.id);
  const history = all.filter((j) => j !== active).slice(0, 4);
  const online = (workers.data ?? []).filter((w) => w.online);
  const hasSow = project.documents.length > 0;
  const hasRepo = !!project.gitRepoUrl;
  const hasProfile = !!project.profile;
  const existing = project.kind === 'EXISTING';
  const workerGone = !!active?.worker && !active.worker.online && active.status !== 'QUEUED';
  const needsText = modal === 'FEATURE' || modal === 'BUGFIX';
  const canSubmit = !needsText || (title.trim().length > 0 && notes.trim().length > 0);

  const copy = async () => {
    await navigator.clipboard.writeText(CONNECT_PROMPT).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const actions = (
    <div className="flex flex-wrap gap-2">
      {!existing && (
        <Button variant="primary" size="sm" disabled={!hasSow} title={hasSow ? undefined : 'Upload the SOW first'} onClick={() => setModal('BUILD_PROJECT')}>
          <Rocket className="h-3.5 w-3.5" /> Start build
        </Button>
      )}
      <Button variant={existing && !hasProfile ? 'primary' : 'secondary'} size="sm" disabled={!hasRepo} title={hasRepo ? undefined : 'Add the repository URL first'} onClick={() => setModal('ANALYZE_REPO')}>
        <ScanSearch className="h-3.5 w-3.5" /> {hasProfile ? 'Re-analyze' : 'Analyze repo'}
      </Button>
      <Button variant={existing && hasProfile ? 'primary' : 'secondary'} size="sm" disabled={!hasRepo} title={hasRepo ? undefined : 'Add the repository URL first'} onClick={() => setModal('FEATURE')}>
        <Lightbulb className="h-3.5 w-3.5" /> New feature
      </Button>
      <Button size="sm" disabled={!hasRepo} title={hasRepo ? undefined : 'Add the repository URL first'} onClick={() => setModal('BUGFIX')}>
        <Bug className="h-3.5 w-3.5" /> Report bug
      </Button>
    </div>
  );

  const m = modal ? MODAL[modal] : null;

  return (
    <Card
      title="Agent work"
      action={
        <Button size="sm" variant="ghost" onClick={() => setShowSettings(true)}>
          <Settings2 className="h-3.5 w-3.5" /> Settings
        </Button>
      }
    >
      {showSettings && <AgentSettingsModal project={project} onClose={() => setShowSettings(false)} />}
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
            <p className="mt-1.5">In Kiro, open the folder where the code should live and send this message. Then queue work here.</p>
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
              <span className="text-sm font-medium text-zinc-200">{jobName(active)}</span>
              {active.recoveryNote && (
                <Badge tone="amber" className="ml-auto">
                  Attempt {Math.min(active.attempts + (active.status === 'QUEUED' ? 1 : 0), active.maxAttempts)} of {active.maxAttempts}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {active.status === 'QUEUED'
                ? `Queued ${timeAgo(active.createdAt)}. ${queueInfo ? `${ordinal(queueInfo.position)} in line${queueInfo.eligibleSessions === 0 ? ', and no idle session can take it yet' : ''}.` : 'Waiting for a Kiro session.'}`
                : `Started ${timeAgo(active.startedAt)} by ${active.worker?.name ?? 'an agent'}`}
            </p>
            {active.status === 'PAUSED' && active.pauseReason === 'TIME_LIMIT' && (
              <p className="mt-2 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-200">
                Paused automatically: the run-time limit was reached. Resume to give the agent another window, or stop it.
              </p>
            )}
            {active.recoveryNote && <p className="mt-2 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-200">{active.recoveryNote}</p>}
            {active.branchName && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-2xs text-zinc-400">
                <GitBranch className="h-3 w-3" /> {active.branchName}
              </p>
            )}
            {active.instructions && <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs text-zinc-400">{active.instructions}</p>}
            {workerGone && <p className="mt-2 text-xs text-amber-300">The agent session went offline. If it stays offline, AIDMP takes the job back automatically. You can also reopen Kiro and send the connect message, or requeue the job now.</p>}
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
          <div className="space-y-3">
            <p className="text-xs text-zinc-500">
              {existing
                ? hasProfile
                  ? 'The agent knows this codebase. Queue a feature or report a bug: each one gets its own branch and a plan for you to approve.'
                  : 'Start with a repository analysis. The agent reads the code and saves a profile that later features and bug fixes build on.'
                : hasSow
                  ? 'Ready. Start a build and the connected Kiro session plans the work from the SOW, then asks you to approve the plan in the Inbox.'
                  : 'Upload the SOW to this project to enable builds.'}
            </p>
            {actions}
          </div>
        )}

        {active && (
          <>
            {active.status !== 'QUEUED' && <LiveView project={project} />}
            <div>
              <div className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-zinc-500">Message the agent</div>
              <NotesThread projectId={project.id} compact placeholder="Steer the agent, for example: use the existing logger. It reads this at its next checkpoint." />
            </div>
          </>
        )}

        {history.length > 0 && (
          <div>
            <div className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-zinc-500">Previous work</div>
            <div className="divide-y divide-line rounded-md border border-line">
              {history.map((j) => {
                const pr = j.prUrl ?? (j.status === 'COMPLETED' ? compareUrl(project.gitRepoUrl, j.branchName) : null);
                return (
                  <div key={j.id} className="px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Badge tone={jobStatusTone[j.status]} dot>
                        {titleCase(j.status)}
                      </Badge>
                      <span className="min-w-0 flex-1 truncate text-zinc-300">{jobName(j)}</span>
                      {j.attempts > 1 && <span className="shrink-0 text-2xs text-amber-300">{j.attempts} attempts</span>}
                      <span className="shrink-0 text-2xs text-zinc-500">{formatDateTime(j.finishedAt ?? j.createdAt)}</span>
                    </div>
                    {(j.summary || j.branchName || pr) && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-1 text-2xs text-zinc-500">
                        {j.summary && <span className="min-w-0 flex-1 truncate">{j.summary}</span>}
                        {j.branchName && (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <GitBranch className="h-3 w-3" /> {j.branchName}
                          </span>
                        )}
                        {pr && (
                          <a href={pr} target="_blank" rel="noreferrer" className={cn('inline-flex items-center gap-1 hover:underline', j.prUrl ? 'text-accent' : 'text-zinc-400')}>
                            {j.prUrl ? 'Pull request' : 'Open pull request'} <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {m && (
        <Modal
          open
          onClose={() => setModal(null)}
          title={m.title}
          description={m.description}
          footer={
            <>
              <Button variant="ghost" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={start.isPending} disabled={!canSubmit} onClick={() => start.mutate()}>
                {m.submit}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {needsText && (
              <Field label="Title *">
                <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} placeholder={modal === 'FEATURE' ? 'e.g. Dark mode' : 'e.g. Login fails for emails with +'} autoFocus />
              </Field>
            )}
            <Field label={m.notesLabel} hint={m.notesHint}>
              <textarea className="input min-h-[110px]" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} />
            </Field>
          </div>
          {online.length === 0 && <p className="mt-3 text-xs text-amber-300">No Kiro session is connected yet. The work waits in the queue until you send “{CONNECT_PROMPT}” in Kiro.</p>}
        </Modal>
      )}
      <ConfirmDialog
        open={confirmStop}
        title={active?.status === 'QUEUED' ? 'Cancel job' : 'Stop job'}
        message={active?.status === 'QUEUED' ? 'Remove this job from the queue?' : 'The agent stops at its next checkpoint. Work already done stays on its branch.'}
        confirmLabel={active?.status === 'QUEUED' ? 'Cancel job' : 'Stop job'}
        loading={act.isPending}
        onConfirm={() => {
          if (active) act.mutate(() => jobsApi.cancel(active.id), { onSuccess: () => setConfirmStop(false) });
        }}
        onClose={() => setConfirmStop(false)}
      />
    </Card>
  );
}
