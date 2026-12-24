import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Columns3, Link2, Plus, RotateCcw, Search, SkipForward, Table2, Trash2 } from 'lucide-react';
import { PRIORITIES, TASK_STATUSES, type Task, type TaskStatus } from '@aidmp/shared';
import { agentsApi, tasksApi, type TaskInput } from '../api/endpoints';
import { TaskFormModal } from '../components/tasks/TaskFormModal';
import { AgentChip, DueDate, PriorityLabel } from '../components/tasks/TaskBits';
import { StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, Loading, PageHeader, Select, Tabs } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { useProjectScope } from '../context/ProjectContext';
import { cn, titleCase } from '../lib/format';
import { taskStatusTone, toneDot } from '../lib/status';

type ModalState = { mode: 'create'; status?: TaskStatus } | { mode: 'edit'; task: Task } | null;

export function TasksPage() {
  const { projectId } = useProjectScope();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'board' | 'table'>(() => (localStorage.getItem('aidmp.taskView') as 'board' | 'table') ?? 'board');
  const [search, setSearch] = useState('');
  const [priority, setPriority] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [modal, setModal] = useState<ModalState>(null);
  const [toDelete, setToDelete] = useState<Task | null>(null);
  const qc = useQueryClient();
  const toast = useToast();

  useEffect(() => localStorage.setItem('aidmp.taskView', view), [view]);

  const filters = { projectId, priority: priority || undefined, assigneeId: assigneeId || undefined, search: search.trim() || undefined };
  const { data: tasks, isLoading, error, refetch } = useQuery({ queryKey: ['tasks', filters], queryFn: () => tasksApi.list(filters) });
  const { data: agents } = useQuery({ queryKey: ['agents', {}], queryFn: () => agentsApi.list() });

  // Open a task from a deep link (?task=id), e.g. from global search.
  useEffect(() => {
    const id = params.get('task');
    if (id && tasks) {
      const t = tasks.find((x) => x.id === id);
      if (t) setModal({ mode: 'edit', task: t });
      params.delete('task');
      setParams(params, { replace: true });
    }
  }, [params, tasks, setParams]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['tasks'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['project'] });
    qc.invalidateQueries({ queryKey: ['projects'] });
  };

  const create = useMutation({ mutationFn: (input: TaskInput) => tasksApi.create(input), onSuccess: (t) => { invalidate(); toast.success(`Task #${t.number} created`); } });
  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: TaskInput }) => tasksApi.update(id, input),
    onMutate: async ({ id, input }) => {
      // Optimistic status change for drag & drop
      if (!input.status || Object.keys(input).length > 1) return;
      await qc.cancelQueries({ queryKey: ['tasks', filters] });
      const prev = qc.getQueryData<Task[]>(['tasks', filters]);
      qc.setQueryData<Task[]>(['tasks', filters], (old) => old?.map((t) => (t.id === id ? { ...t, status: input.status as TaskStatus } : t)));
      return { prev };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['tasks', filters], ctx.prev);
      toast.error(e.message);
    },
    onSettled: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => tasksApi.remove(id),
    onSuccess: () => { invalidate(); setToDelete(null); setModal(null); toast.success('Task deleted'); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Tasks"
        description={projectId ? 'Tasks for the selected project.' : 'Tasks across all projects. Select a project in the top bar to focus.'}
        actions={
          <Button variant="primary" onClick={() => setModal({ mode: 'create' })}>
            <Plus className="h-4 w-4" /> New task
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter tasks…" className="input h-8 w-56 py-0 pl-8" />
        </div>
        <Select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-36" aria-label="Priority filter">
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {titleCase(p)}
            </option>
          ))}
        </Select>
        <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className="w-40" aria-label="Agent filter">
          <option value="">All agents</option>
          {agents?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <div className="ml-auto">
          <Tabs
            value={view}
            onChange={setView}
            options={[
              { value: 'board', label: <><Columns3 className="h-3.5 w-3.5" /> Board</> },
              { value: 'table', label: <><Table2 className="h-3.5 w-3.5" /> Table</> },
            ]}
          />
        </div>
      </div>

      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : view === 'board' ? (
        <KanbanBoard
          tasks={tasks ?? []}
          showProject={!projectId}
          onOpen={(t) => setModal({ mode: 'edit', task: t })}
          onAdd={(status) => setModal({ mode: 'create', status })}
          onMove={(t, status) => status !== t.status && update.mutate({ id: t.id, input: { status } })}
        />
      ) : (
        <TaskTable tasks={tasks ?? []} showProject={!projectId} onOpen={(t) => setModal({ mode: 'edit', task: t })} onDelete={setToDelete} onStatus={(t, status) => update.mutate({ id: t.id, input: { status } })} />
      )}

      {modal && (
        <TaskFormModal
          key={modal.mode === 'edit' ? modal.task.id : 'new'}
          open
          task={modal.mode === 'edit' ? modal.task : undefined}
          defaultProjectId={projectId}
          defaultStatus={modal.mode === 'create' ? modal.status : undefined}
          onClose={() => setModal(null)}
          onSubmit={(input) => (modal.mode === 'edit' ? update.mutateAsync({ id: modal.task.id, input }) : create.mutateAsync(input))}
          onDelete={modal.mode === 'edit' ? () => setToDelete(modal.task) : undefined}
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        title="Delete task"
        message={toDelete ? `Delete task #${toDelete.number} "${toDelete.title}"? Dependencies on it will be removed.` : ''}
        loading={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
        onClose={() => setToDelete(null)}
      />
    </div>
  );
}

function KanbanBoard({
  tasks,
  showProject,
  onOpen,
  onAdd,
  onMove,
}: {
  tasks: Task[];
  showProject: boolean;
  onOpen: (t: Task) => void;
  onAdd: (s: TaskStatus) => void;
  onMove: (t: Task, s: TaskStatus) => void;
}) {
  const [dragOver, setDragOver] = useState<TaskStatus | null>(null);
  const byStatus = useMemo(() => {
    const m = Object.fromEntries(TASK_STATUSES.map((s) => [s, [] as Task[]])) as Record<TaskStatus, Task[]>;
    for (const t of tasks) m[t.status].push(t);
    return m;
  }, [tasks]);

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
      <div className="flex min-w-max gap-3">
        {TASK_STATUSES.map((status) => (
          <div
            key={status}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(status);
            }}
            onDragLeave={() => setDragOver((s) => (s === status ? null : s))}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(null);
              const id = e.dataTransfer.getData('text/task-id');
              const t = tasks.find((x) => x.id === id);
              if (t) onMove(t, status);
            }}
            className={cn('flex w-72 flex-col rounded-xl border bg-surface-2/60', dragOver === status ? 'border-accent/60 bg-accent-muted' : 'border-line')}
          >
            <div className="flex items-center justify-between px-3 py-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
                <span className={cn('h-2 w-2 rounded-full', toneDot[taskStatusTone[status]])} />
                {titleCase(status)}
                <span className="text-zinc-500">{byStatus[status].length}</span>
              </div>
              <button onClick={() => onAdd(status)} className="rounded p-0.5 text-zinc-500 hover:bg-surface-3 hover:text-zinc-200" aria-label={`Add task to ${titleCase(status)}`}>
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex min-h-[120px] flex-1 flex-col gap-2 px-2 pb-2">
              {byStatus[status].map((t) => (
                <button
                  key={t.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/task-id', t.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => onOpen(t)}
                  className="cursor-grab rounded-lg border border-line bg-surface-1 p-3 text-left shadow-card transition-colors hover:border-line-strong active:cursor-grabbing"
                >
                  <div className="flex items-center justify-between text-2xs text-zinc-500">
                    <span className="font-mono">#{t.number}</span>
                    <PriorityLabel priority={t.priority} showText={false} />
                  </div>
                  <div className="mt-1 text-sm leading-snug text-zinc-100">{t.title}</div>
                  {showProject && <div className="mt-1 truncate text-2xs text-zinc-500">{t.project.name}</div>}
                  <div className="mt-3 flex items-center justify-between">
                    <AgentChip name={t.assignee?.name} />
                    <div className="flex items-center gap-2">
                      {t.dependencies.length > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-2xs text-zinc-500" title={`Depends on ${t.dependencies.map((d) => `#${d.number}`).join(', ')}`}>
                          <Link2 className="h-3 w-3" />
                          {t.dependencies.length}
                        </span>
                      )}
                      <DueDate iso={t.dueDate} done={t.status === 'DONE'} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TaskTable({
  tasks,
  showProject,
  onOpen,
  onDelete,
  onStatus,
}: {
  tasks: Task[];
  showProject: boolean;
  onOpen: (t: Task) => void;
  onDelete: (t: Task) => void;
  onStatus: (t: Task, s: TaskStatus) => void;
}) {
  if (!tasks.length) return <EmptyState title="No tasks found" description="Create a task or adjust the filters." />;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[960px]">
        <thead className="border-b border-line">
          <tr>
            <th className="th w-16">ID</th>
            <th className="th">Title</th>
            {showProject && <th className="th">Project</th>}
            <th className="th">Status</th>
            <th className="th">Priority</th>
            <th className="th">Agent</th>
            <th className="th">Depends on</th>
            <th className="th">Due</th>
            <th className="th w-10" />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {tasks.map((t) => (
            <tr key={t.id} className="group hover:bg-surface-2">
              <td className="td font-mono text-2xs text-zinc-500">#{t.number}</td>
              <td className="td">
                <button onClick={() => onOpen(t)} className="text-left text-zinc-100 hover:text-accent">
                  {t.title}
                </button>
              </td>
              {showProject && <td className="td text-xs text-zinc-400">{t.project.name}</td>}
              <td className="td">
                <div className="relative inline-block">
                  <StatusBadge value={t.status} tones={taskStatusTone} />
                  <select
                    aria-label="Change status"
                    value={t.status}
                    onChange={(e) => onStatus(t, e.target.value as TaskStatus)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {titleCase(s)}
                      </option>
                    ))}
                  </select>
                </div>
              </td>
              <td className="td">
                <PriorityLabel priority={t.priority} />
              </td>
              <td className="td">
                <AgentChip name={t.assignee?.name} />
              </td>
              <td className="td text-2xs text-zinc-500">{t.dependencies.length ? t.dependencies.map((d) => `#${d.number}`).join(', ') : '—'}</td>
              <td className="td">
                <DueDate iso={t.dueDate} done={t.status === 'DONE'} />
              </td>
              <td className="td">
                <div className="flex items-center justify-end gap-1">
                  {(t.status === 'FAILED' || t.status === 'SKIPPED') && (
                    <button onClick={() => onStatus(t, 'TODO')} className="inline-flex items-center gap-1 rounded border border-line px-1.5 py-0.5 text-2xs text-zinc-300 hover:border-line-strong" title="Put the task back in the queue">
                      <RotateCcw className="h-3 w-3" /> Retry
                    </button>
                  )}
                  {t.status === 'FAILED' && (
                    <button onClick={() => onStatus(t, 'SKIPPED')} className="inline-flex items-center gap-1 rounded border border-line px-1.5 py-0.5 text-2xs text-zinc-300 hover:border-line-strong" title="Don't do this task">
                      <SkipForward className="h-3 w-3" /> Skip
                    </button>
                  )}
                  <button onClick={() => onDelete(t)} className="rounded p-1 text-zinc-600 opacity-0 hover:text-rose-400 group-hover:opacity-100" aria-label="Delete task">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
