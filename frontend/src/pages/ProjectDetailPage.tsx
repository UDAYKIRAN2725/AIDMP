import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bot, Download, ExternalLink, FileText, FolderOpen, ListTodo, Pencil, Trash2, Upload } from 'lucide-react';
import { TASK_STATUSES } from '@aidmp/shared';
import { projectsApi, type ProjectInput } from '../api/endpoints';
import { BuildPanel } from '../components/BuildPanel';
import { ProfileCard } from '../components/ProfileCard';
import { ProjectFormModal } from '../components/ProjectForm';
import { Badge, StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Card, EmptyState, ErrorState, Loading, ProgressBar } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { useProjectScope } from '../context/ProjectContext';
import { formatBytes, formatDate, timeAgo, titleCase } from '../lib/format';
import { agentStatusTone, projectStatusTone, taskStatusTone, toneHex } from '../lib/status';

export function ProjectDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { setProjectId } = useProjectScope();
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [docToDelete, setDocToDelete] = useState<string | null>(null);

  const { data: p, isLoading, error, refetch } = useQuery({ queryKey: ['project', id], queryFn: () => projectsApi.get(id) });
  const { data: activities } = useQuery({ queryKey: ['project', id, 'activities'], queryFn: () => projectsApi.activities(id), enabled: !!p });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['project', id] });
    qc.invalidateQueries({ queryKey: ['projects'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const update = useMutation({ mutationFn: (input: Partial<ProjectInput>) => projectsApi.update(id, input), onSuccess: () => { invalidate(); toast.success('Project updated'); } });
  const remove = useMutation({
    mutationFn: () => projectsApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setProjectId(undefined);
      toast.success('Project deleted');
      navigate('/projects');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const upload = useMutation({
    mutationFn: (file: File) => projectsApi.uploadDocument(id, file),
    onSuccess: (d) => { invalidate(); toast.success(`Uploaded ${d.originalName}`); },
    onError: (e: Error) => toast.error(e.message),
  });
  const removeDoc = useMutation({
    mutationFn: (docId: string) => projectsApi.removeDocument(docId),
    onSuccess: () => { invalidate(); setDocToDelete(null); toast.success('Document deleted'); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Loading />;
  if (error || !p) return <ErrorState error={error} onRetry={refetch} />;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/projects" className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-300">
          <ArrowLeft className="h-3.5 w-3.5" /> Projects
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="text-lg font-semibold tracking-tight text-zinc-100">{p.name}</h1>
              <StatusBadge value={p.status} tones={projectStatusTone} />
              {p.kind === 'EXISTING' && <Badge tone="cyan">Existing codebase</Badge>}
            </div>
            <p className="mt-1 max-w-3xl text-sm text-zinc-500">{p.description || 'No description'}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              onClick={() => {
                setProjectId(p.id);
                navigate('/tasks');
              }}
            >
              <ListTodo className="h-4 w-4" /> Open tasks
            </Button>
            <Button onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
            <Button variant="ghost" onClick={() => setConfirmDelete(true)} aria-label="Delete project">
              <Trash2 className="h-4 w-4 text-rose-400" />
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Overview" className="lg:col-span-2">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm md:grid-cols-3">
            <Meta label="Status">
              <select
                aria-label="Change status"
                value={p.status}
                onChange={(e) => update.mutate({ status: e.target.value })}
                className="input h-7 w-auto py-0 text-xs"
              >
                {Object.keys(projectStatusTone).map((s) => (
                  <option key={s} value={s}>
                    {titleCase(s)}
                  </option>
                ))}
              </select>
            </Meta>
            <Meta label="Start date">{formatDate(p.startDate)}</Meta>
            <Meta label="Expected completion">{formatDate(p.expectedEndDate)}</Meta>
            <Meta label="Owner">{p.owner.name}</Meta>
            <Meta label="Repository">
              {p.gitRepoUrl ? (
                <a href={p.gitRepoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
                  {p.gitRepository?.name ?? p.gitRepoUrl} <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                '—'
              )}
            </Meta>
            <Meta label="Created">{formatDate(p.createdAt)}</Meta>
          </dl>
          <div className="mt-5 flex items-start gap-2 rounded-md border border-line bg-surface-0 px-3 py-2 text-2xs text-zinc-500">
            <FolderOpen className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="break-all font-mono">{p.workspacePath}</span>
          </div>
        </Card>

        <Card title="Progress">
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-semibold tabular-nums text-zinc-100">{p.progress}%</span>
            <span className="text-xs text-zinc-500">
              {p.doneTaskCount}/{p.taskCount} tasks done
            </span>
          </div>
          <ProgressBar value={p.progress} className="mt-2" />
          <div className="mt-4 space-y-1.5">
            {TASK_STATUSES.map((s) => (
              <div key={s} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-zinc-400">
                  <span className="h-2 w-2 rounded-sm" style={{ background: toneHex[taskStatusTone[s]] }} /> {titleCase(s)}
                </span>
                <span className="tabular-nums text-zinc-300">{p.taskBreakdown[s]}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card
          title="Documents"
          className="lg:col-span-2"
          bodyClassName="divide-y divide-line"
          action={
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) upload.mutate(f);
                  e.target.value = '';
                }}
              />
              <Button size="sm" loading={upload.isPending} onClick={() => fileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> Upload SOW
              </Button>
            </>
          }
        >
          {p.documents.length === 0 && <EmptyState title="No documents" description="Upload a Statement of Work (PDF or DOCX). Automatic analysis will be added in a later phase." />}
          {p.documents.map((d) => (
            <div key={d.id} className="flex items-center gap-3 px-4 py-2.5">
              <FileText className="h-4 w-4 shrink-0 text-zinc-500" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-zinc-200">{d.originalName}</div>
                <div className="text-2xs text-zinc-500">
                  {formatBytes(d.sizeBytes)} · uploaded {timeAgo(d.createdAt)}
                </div>
              </div>
              <a href={projectsApi.documentUrl(d.id)} className="rounded p-1.5 text-zinc-400 hover:bg-surface-2 hover:text-zinc-200" aria-label="Download">
                <Download className="h-4 w-4" />
              </a>
              <button onClick={() => setDocToDelete(d.id)} className="rounded p-1.5 text-zinc-400 hover:bg-surface-2 hover:text-rose-400" aria-label="Delete document">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </Card>

        <Card title="Agents" bodyClassName="divide-y divide-line">
          {p.agents.length === 0 && <EmptyState title="No agents assigned" />}
          {p.agents.map((a) => (
            <Link key={a.id} to={`/agents/${a.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
              <Bot className="h-4 w-4 text-zinc-500" />
              <div className="min-w-0 flex-1">
                <div className="text-sm text-zinc-200">{a.name}</div>
                <div className="text-2xs text-zinc-500">{titleCase(a.type)}</div>
              </div>
              <StatusBadge value={a.status} tones={agentStatusTone} />
            </Link>
          ))}
        </Card>
      </div>

      <BuildPanel project={p} />
      {(p.kind === 'EXISTING' || p.profile) && <ProfileCard project={p} />}

      <Card title="Activity" bodyClassName="divide-y divide-line">
        {!activities?.length && <EmptyState title="No activity yet" />}
        {activities?.map((a) => (
          <div key={a.id} className="flex items-center gap-3 px-4 py-2.5">
            <div className="h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-600" />
            <div className="min-w-0 flex-1 text-sm text-zinc-300">{a.message}</div>
            <div className="shrink-0 text-2xs text-zinc-500">
              {a.actorName} · {timeAgo(a.createdAt)}
            </div>
          </div>
        ))}
      </Card>

      {editing && <ProjectFormModal open initial={p} onClose={() => setEditing(false)} onSubmit={(input) => update.mutateAsync(input)} />}
      <ConfirmDialog
        open={confirmDelete}
        title="Delete project"
        message={`Delete "${p.name}" and all of its tasks, documents, test results and activity? This cannot be undone.`}
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
      <ConfirmDialog
        open={!!docToDelete}
        title="Delete document"
        message="Delete this document from the project workspace?"
        loading={removeDoc.isPending}
        onConfirm={() => docToDelete && removeDoc.mutate(docToDelete)}
        onClose={() => setDocToDelete(null)}
      />
    </div>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs uppercase tracking-wide text-zinc-500">{label}</dt>
      <dd className="mt-1 truncate text-zinc-200">{children}</dd>
    </div>
  );
}
