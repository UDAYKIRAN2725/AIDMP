import { useState, type FormEvent } from 'react';
import { FileUp, X } from 'lucide-react';
import { PROJECT_STATUSES, type ProjectDetail } from '@aidmp/shared';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { Field } from './ui/Misc';
import { ApiError } from '../api/client';
import type { ProjectInput } from '../api/endpoints';
import { cn, formatBytes, titleCase, toDateInput } from '../lib/format';

const MAX_MB = 20;

interface Props {
  open: boolean;
  onClose: () => void;
  initial?: ProjectDetail;
  onSubmit: (input: ProjectInput, sow: File | null) => Promise<unknown>;
}

export function ProjectFormModal({ open, onClose, initial, onSubmit }: Props) {
  const [form, setForm] = useState<ProjectInput>(() => ({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    status: initial?.status ?? 'PLANNING',
    kind: initial?.kind ?? 'NEW_PRODUCT',
    gitRepoUrl: initial?.gitRepoUrl ?? '',
    startDate: toDateInput(initial?.startDate),
    expectedEndDate: toDateInput(initial?.expectedEndDate),
  }));
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const set = (k: keyof ProjectInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function validateLocal() {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Name is required';
    if (form.startDate && form.expectedEndDate && form.expectedEndDate < form.startDate) e.expectedEndDate = 'Must be on or after the start date';
    if (form.kind === 'EXISTING' && !form.gitRepoUrl?.trim()) e.gitRepoUrl = 'An existing codebase needs its repository URL';
    else if (form.gitRepoUrl && !/^https?:\/\/.+/i.test(form.gitRepoUrl)) e.gitRepoUrl = 'Must be an http(s) URL';
    if (file) {
      if (!/\.(pdf|docx)$/i.test(file.name)) e.file = 'Only PDF or DOCX files';
      else if (file.size > MAX_MB * 1024 * 1024) e.file = `Max ${MAX_MB} MB`;
    }
    return e;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const local = validateLocal();
    setErrors(local);
    if (Object.keys(local).length) return;
    setSubmitting(true);
    try {
      await onSubmit(form, file);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.details?.length) {
        setErrors(Object.fromEntries(err.details.map((d) => [d.path || 'form', d.message])));
      } else {
        setErrors({ form: err instanceof Error ? err.message : 'Failed to save' });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit project' : 'New project'}
      description={initial ? undefined : 'Start a new product from a Statement of Work, or connect an existing codebase to add features and fix bugs.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="project-form" loading={submitting}>
            {initial ? 'Save changes' : 'Create project'}
          </Button>
        </>
      }
    >
      <form id="project-form" onSubmit={submit} className="space-y-4">
        {errors.form && <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{errors.form}</div>}
        {!initial && (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Project type">
            {(
              [
                { value: 'NEW_PRODUCT', title: 'New product', text: 'Build from a Statement of Work' },
                { value: 'EXISTING', title: 'Existing codebase', text: 'Add features and fix bugs in a repository' },
              ] as const
            ).map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={form.kind === o.value}
                onClick={() => setForm((f) => ({ ...f, kind: o.value }))}
                className={cn('rounded-md border p-3 text-left transition-colors', form.kind === o.value ? 'border-accent bg-accent-muted' : 'border-line bg-surface-2 hover:border-line-strong')}
              >
                <div className="text-sm font-medium text-zinc-100">{o.title}</div>
                <div className="mt-0.5 text-2xs text-zinc-500">{o.text}</div>
              </button>
            ))}
          </div>
        )}
        <Field label="Project name *" error={errors.name}>
          <input className="input" value={form.name} onChange={set('name')} placeholder="e.g. Customer Portal Revamp" autoFocus maxLength={120} />
        </Field>
        <Field label="Description" error={errors.description}>
          <textarea className="input min-h-[80px]" value={form.description} onChange={set('description')} placeholder="What is this project about?" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status" error={errors.status}>
            <select className="input" value={form.status} onChange={set('status')}>
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {titleCase(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={form.kind === 'EXISTING' ? 'Git repository URL *' : 'Git repository URL'} error={errors.gitRepoUrl}>
            <input className="input" value={form.gitRepoUrl} onChange={set('gitRepoUrl')} placeholder="https://github.com/org/repo" />
          </Field>
          <Field label="Start date" error={errors.startDate}>
            <input type="date" className="input" value={form.startDate} onChange={set('startDate')} />
          </Field>
          <Field label="Expected completion" error={errors.expectedEndDate}>
            <input type="date" className="input" value={form.expectedEndDate} onChange={set('expectedEndDate')} />
          </Field>
        </div>
        {!initial && (
          <Field label={form.kind === 'EXISTING' ? 'Requirements document (optional)' : 'Statement of Work (optional)'} error={errors.file} hint="PDF or DOCX, up to 20 MB. Stored in the project workspace; analysis comes in a later phase.">
            {file ? (
              <div className="flex items-center justify-between rounded-md border border-line bg-surface-2 px-3 py-2 text-sm">
                <span className="truncate text-zinc-200">{file.name}</span>
                <span className="ml-2 flex items-center gap-2 text-2xs text-zinc-500">
                  {formatBytes(file.size)}
                  <button type="button" onClick={() => setFile(null)} className="text-zinc-400 hover:text-zinc-200" aria-label="Remove file">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ) : (
              <span className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line-strong bg-surface-1 px-3 py-4 text-xs text-zinc-400 hover:border-accent hover:text-zinc-200">
                <FileUp className="h-4 w-4" /> Choose a PDF or DOCX file
                <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </span>
            )}
          </Field>
        )}
      </form>
    </Modal>
  );
}
