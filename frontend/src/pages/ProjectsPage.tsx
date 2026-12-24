import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, FileText, GitBranch, LayoutGrid, List, Plus, Search } from 'lucide-react';
import { PROJECT_STATUSES, type Project } from '@aidmp/shared';
import { projectsApi, type ProjectInput } from '../api/endpoints';
import { ProjectFormModal } from '../components/ProjectForm';
import { Badge, StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, Loading, PageHeader, ProgressBar, Select, Tabs } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { formatDate, titleCase } from '../lib/format';
import { projectStatusTone } from '../lib/status';

export function ProjectsPage() {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'grid' | 'table'>('grid');
  const [creating, setCreating] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['projects', { status, search }],
    queryFn: () => projectsApi.list({ status: status || undefined, search: search.trim() || undefined }),
  });

  const create = useMutation({
    mutationFn: ({ input, sow }: { input: ProjectInput; sow: File | null }) => projectsApi.create(input, sow),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Project "${p.name}" created`);
      navigate(`/projects/${p.id}`);
    },
  });

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Each project has its own workspace, documents, tasks and repository."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> New project
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter projects…" className="input h-8 w-60 py-0 pl-8" />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-40" aria-label="Status filter">
          <option value="">All statuses</option>
          {PROJECT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </Select>
        <div className="ml-auto">
          <Tabs
            value={view}
            onChange={setView}
            options={[
              { value: 'grid', label: <LayoutGrid className="h-3.5 w-3.5" /> },
              { value: 'table', label: <List className="h-3.5 w-3.5" /> },
            ]}
          />
        </div>
      </div>

      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState
          title="No projects found"
          description={search || status ? 'Try changing your filters.' : 'Create your first project to get started.'}
          action={!search && !status && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> New project</Button>}
        />
      ) : view === 'grid' ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </div>
      ) : (
        <ProjectTable projects={data} />
      )}

      {creating && <ProjectFormModal open onClose={() => setCreating(false)} onSubmit={(input, sow) => create.mutateAsync({ input, sow })} />}
    </div>
  );
}

function ProjectCard({ project: p }: { project: Project }) {
  return (
    <Link to={`/projects/${p.id}`} className="card group flex flex-col p-4 transition-colors hover:border-line-strong hover:bg-surface-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-medium text-zinc-100 group-hover:text-accent">{p.name}</h3>
        <div className="flex shrink-0 items-center gap-1.5">
          {p.kind === 'EXISTING' && <Badge tone="cyan">Existing</Badge>}
          <StatusBadge value={p.status} tones={projectStatusTone} />
        </div>
      </div>
      <p className="mt-1.5 line-clamp-2 min-h-[2.5rem] text-xs text-zinc-500">{p.description || 'No description'}</p>
      <div className="mt-4">
        <div className="mb-1.5 flex justify-between text-2xs text-zinc-500">
          <span>
            {p.doneTaskCount}/{p.taskCount} tasks done
          </span>
          <span className="tabular-nums">{p.progress}%</span>
        </div>
        <ProgressBar value={p.progress} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-zinc-500">
        <span className="flex items-center gap-1">
          <CalendarDays className="h-3 w-3" /> {formatDate(p.expectedEndDate)}
        </span>
        <span className="flex items-center gap-1">
          <FileText className="h-3 w-3" /> {p.documentCount} docs
        </span>
        {p.gitRepoUrl && (
          <span className="flex min-w-0 items-center gap-1">
            <GitBranch className="h-3 w-3 shrink-0" /> <span className="truncate">{p.gitRepoUrl.replace(/^https?:\/\/(www\.)?/, '')}</span>
          </span>
        )}
      </div>
    </Link>
  );
}

function ProjectTable({ projects }: { projects: Project[] }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[760px]">
        <thead className="border-b border-line">
          <tr>
            <th className="th">Project</th>
            <th className="th">Status</th>
            <th className="th w-48">Progress</th>
            <th className="th">Start</th>
            <th className="th">Expected end</th>
            <th className="th">Docs</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {projects.map((p) => (
            <tr key={p.id} className="hover:bg-surface-2">
              <td className="td">
                <Link to={`/projects/${p.id}`} className="font-medium text-zinc-100 hover:text-accent">
                  {p.name}
                </Link>
              </td>
              <td className="td">
                <StatusBadge value={p.status} tones={projectStatusTone} />
              </td>
              <td className="td">
                <div className="flex items-center gap-2">
                  <ProgressBar value={p.progress} />
                  <span className="w-9 text-right text-2xs tabular-nums text-zinc-500">{p.progress}%</span>
                </div>
              </td>
              <td className="td text-zinc-400">{formatDate(p.startDate)}</td>
              <td className="td text-zinc-400">{formatDate(p.expectedEndDate)}</td>
              <td className="td text-zinc-400">{p.documentCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
