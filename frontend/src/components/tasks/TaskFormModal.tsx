import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw, SkipForward } from 'lucide-react';
import { NotesThread } from '../NotesThread';
import { PRIORITIES, TASK_STATUSES, type Task } from '@aidmp/shared';
import { agentsApi, projectsApi, tasksApi, type TaskInput } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Field } from '../ui/Misc';
import { titleCase, toDateInput } from '../../lib/format';

interface Props {
  open: boolean;
  onClose: () => void;
  task?: Task;
  defaultProjectId?: string;
  defaultStatus?: string;
  onSubmit: (input: TaskInput) => Promise<unknown>;
  onDelete?: () => void;
}

export function TaskFormModal({ open, onClose, task, defaultProjectId, defaultStatus, onSubmit, onDelete }: Props) {
  const [form, setForm] = useState({
    projectId: task?.projectId ?? defaultProjectId ?? '',
    title: task?.title ?? '',
    description: task?.description ?? '',
    acceptanceCriteria: task?.acceptanceCriteria ?? '',
    status: task?.status ?? defaultStatus ?? 'BACKLOG',
    priority: task?.priority ?? 'MEDIUM',
    assigneeId: task?.assigneeId ?? '',
    dueDate: toDateInput(task?.dueDate),
    dependsOnIds: task?.dependencies.map((d) => d.id) ?? [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const { data: projects } = useQuery({ queryKey: ['projects', {}], queryFn: () => projectsApi.list() });
  const { data: agents } = useQuery({ queryKey: ['agents', {}], queryFn: () => agentsApi.list() });
  const { data: projectTasks } = useQuery({
    queryKey: ['tasks', { projectId: form.projectId }],
    queryFn: () => tasksApi.list({ projectId: form.projectId }),
    enabled: !!form.projectId,
  });
  const candidates = useMemo(() => (projectTasks ?? []).filter((t) => t.id !== task?.id), [projectTasks, task?.id]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value, ...(k === 'projectId' ? { dependsOnIds: [] } : {}) }));

  const toggleDep = (id: string) =>
    setForm((f) => ({ ...f, dependsOnIds: f.dependsOnIds.includes(id) ? f.dependsOnIds.filter((d) => d !== id) : [...f.dependsOnIds, id] }));

  /** Retry or skip: change only the status, then close. */
  async function quick(status: string) {
    setSubmitting(true);
    try {
      await onSubmit({ status });
      onClose();
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to update the task' });
    } finally {
      setSubmitting(false);
    }
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const local: Record<string, string> = {};
    if (!form.projectId) local.projectId = 'Select a project';
    if (!form.title.trim()) local.title = 'Title is required';
    setErrors(local);
    if (Object.keys(local).length) return;

    setSubmitting(true);
    try {
      const payload: TaskInput = {
        title: form.title,
        description: form.description || null,
        acceptanceCriteria: form.acceptanceCriteria || null,
        status: form.status,
        priority: form.priority,
        assigneeId: form.assigneeId || null,
        dueDate: form.dueDate || null,
        dependsOnIds: form.dependsOnIds,
        ...(task ? {} : { projectId: form.projectId }),
      };
      await onSubmit(payload);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.details?.length) setErrors(Object.fromEntries(err.details.map((d) => [d.path || 'form', d.message])));
      else setErrors({ form: err instanceof Error ? err.message : 'Failed to save' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={task ? `Edit task #${task.number}` : 'New task'}
      footer={
        <>
          {onDelete && (
            <Button variant="ghost" className="mr-auto text-rose-400 hover:text-rose-300" onClick={onDelete}>
              Delete task
            </Button>
          )}
          {task && (task.status === 'FAILED' || task.status === 'SKIPPED') && (
            <Button loading={submitting} onClick={() => quick('TODO')} title="Put the task back in the queue. Write a note first to tell the agent what changed.">
              <RotateCcw className="h-3.5 w-3.5" /> Retry
            </Button>
          )}
          {task && task.status !== 'DONE' && task.status !== 'SKIPPED' && (
            <Button loading={submitting} onClick={() => quick('SKIPPED')} title="The agent will not do this task. It no longer counts towards progress.">
              <SkipForward className="h-3.5 w-3.5" /> Skip
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="task-form" loading={submitting}>
            {task ? 'Save changes' : 'Create task'}
          </Button>
        </>
      }
    >
      <form id="task-form" onSubmit={submit} className="grid gap-4 md:grid-cols-3">
        {errors.form && <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 md:col-span-3">{errors.form}</div>}
        <div className="space-y-4 md:col-span-2">
          <Field label="Title *" error={errors.title}>
            <input className="input" value={form.title} onChange={set('title')} autoFocus maxLength={200} placeholder="Short summary of the work" />
          </Field>
          <Field label="Description" error={errors.description}>
            <textarea className="input min-h-[110px]" value={form.description} onChange={set('description')} placeholder="Context, scope and implementation notes" />
          </Field>
          <Field label="Acceptance criteria" error={errors.acceptanceCriteria}>
            <textarea className="input min-h-[90px] font-mono text-xs" value={form.acceptanceCriteria} onChange={set('acceptanceCriteria')} placeholder={'- Criterion one\n- Criterion two'} />
          </Field>
          <div>
            <span className="label">Depends on {errors.dependsOnIds && <span className="ml-2 text-rose-400">{errors.dependsOnIds}</span>}</span>
            <div className="max-h-40 overflow-y-auto rounded-md border border-line bg-surface-1">
              {!form.projectId && <div className="px-3 py-2 text-xs text-zinc-500">Select a project first</div>}
              {form.projectId && candidates.length === 0 && <div className="px-3 py-2 text-xs text-zinc-500">No other tasks in this project</div>}
              {candidates.map((t) => (
                <label key={t.id} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs hover:bg-surface-2">
                  <input type="checkbox" checked={form.dependsOnIds.includes(t.id)} onChange={() => toggleDep(t.id)} className="accent-[#6e7bff]" />
                  <span className="font-mono text-zinc-500">#{t.number}</span>
                  <span className="truncate text-zinc-300">{t.title}</span>
                  <span className="ml-auto text-2xs text-zinc-500">{titleCase(t.status)}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <Field label="Project *" error={errors.projectId}>
            <select className="input" value={form.projectId} onChange={set('projectId')} disabled={!!task}>
              <option value="">Select project…</option>
              {projects?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status" error={errors.status}>
            <select className="input" value={form.status} onChange={set('status')}>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {titleCase(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority" error={errors.priority}>
            <select className="input" value={form.priority} onChange={set('priority')}>
              {PRIORITIES.map((s) => (
                <option key={s} value={s}>
                  {titleCase(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Assigned agent" error={errors.assigneeId}>
            <select className="input" value={form.assigneeId} onChange={set('assigneeId')}>
              <option value="">Unassigned</option>
              {agents?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {titleCase(a.type)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Due date" error={errors.dueDate}>
            <input type="date" className="input" value={form.dueDate} onChange={set('dueDate')} />
          </Field>
        </div>
      </form>
      {task && (
        <div className="mt-5 border-t border-line pt-4">
          <div className="mb-2 text-2xs font-medium uppercase tracking-wide text-zinc-500">Notes for the agent</div>
          <NotesThread projectId={task.projectId} taskId={task.id} placeholder="For example: retry now that the API key is set, or use the existing helper in utils/" />
        </div>
      )}
    </Modal>
  );
}
