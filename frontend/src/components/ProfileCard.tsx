import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, ScanSearch } from 'lucide-react';
import type { ProjectDetail, ProjectProfile } from '@aidmp/shared';
import { profileApi, type ProfileInput } from '../api/endpoints';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { Card, EmptyState, Field } from './ui/Misc';
import { useToast } from './ui/Toast';
import { timeAgo } from '../lib/format';

/** What the agent knows about an existing codebase. The user can correct it; features and bug fixes read it. */
export function ProfileCard({ project }: { project: ProjectDetail }) {
  const [editing, setEditing] = useState(false);
  const p = project.profile;

  return (
    <Card
      title="Project profile"
      action={
        <Button size="sm" onClick={() => setEditing(true)}>
          <Pencil className="h-3.5 w-3.5" /> {p ? 'Edit' : 'Write profile'}
        </Button>
      }
    >
      {!p ? (
        <EmptyState
          title="Not analyzed yet"
          description="Queue “Analyze repo” under Agent work. The agent reads the code and saves what it learns here: stack, structure, conventions and the commands to build and test."
          action={<ScanSearch className="h-5 w-5 text-zinc-600" />}
        />
      ) : (
        <div className="space-y-4 text-sm">
          <p className="whitespace-pre-wrap text-zinc-300">{p.summary}</p>
          <dl className="grid gap-x-6 gap-y-3 md:grid-cols-2">
            <Item label="Tech stack" value={p.techStack} />
            <Item label="Default branch" value={p.defaultBranch} mono />
            <Item label="Build" value={p.buildCommand} mono />
            <Item label="Test" value={p.testCommand} mono />
            <Item label="Run" value={p.runCommand} mono />
          </dl>
          <Item label="Structure" value={p.structure} pre />
          <Item label="Conventions" value={p.conventions} pre />
          <p className="text-2xs text-zinc-500">Updated {timeAgo(p.updatedAt)}{p.analyzedByJobId ? ' from a repository analysis' : ' by hand'}</p>
        </div>
      )}
      {editing && <ProfileModal project={project} onClose={() => setEditing(false)} />}
    </Card>
  );
}

function Item({ label, value, mono, pre }: { label: string; value: string | null; mono?: boolean; pre?: boolean }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-2xs uppercase tracking-wide text-zinc-500">{label}</dt>
      <dd className={`mt-1 text-zinc-300 ${mono ? 'font-mono text-xs' : ''} ${pre ? 'whitespace-pre-wrap' : 'break-words'}`}>{value}</dd>
    </div>
  );
}

const fromProfile = (p: ProjectProfile | null): Required<{ [K in keyof ProfileInput]: string }> => ({
  summary: p?.summary ?? '',
  techStack: p?.techStack ?? '',
  structure: p?.structure ?? '',
  conventions: p?.conventions ?? '',
  buildCommand: p?.buildCommand ?? '',
  testCommand: p?.testCommand ?? '',
  runCommand: p?.runCommand ?? '',
  defaultBranch: p?.defaultBranch ?? '',
});

function ProfileModal({ project, onClose }: { project: ProjectDetail; onClose: () => void }) {
  const [form, setForm] = useState(fromProfile(project.profile));
  const [error, setError] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: () => profileApi.save(project.id, form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project', project.id] });
      toast.success('Profile saved');
      onClose();
    },
    onError: (e: Error) => setError(e.message),
  });

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Project profile"
      description="Correct anything the agent got wrong. Future features and bug fixes follow what is written here."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={!form.summary.trim()} onClick={() => save.mutate()}>
            Save profile
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</div>}
        <Field label="Summary *">
          <textarea className="input min-h-[90px]" value={form.summary} onChange={set('summary')} maxLength={8000} autoFocus />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Tech stack">
            <input className="input" value={form.techStack} onChange={set('techStack')} placeholder="TypeScript, Express, React" />
          </Field>
          <Field label="Default branch">
            <input className="input font-mono" value={form.defaultBranch} onChange={set('defaultBranch')} placeholder="main" />
          </Field>
          <Field label="Build command">
            <input className="input font-mono" value={form.buildCommand} onChange={set('buildCommand')} placeholder="npm run build" />
          </Field>
          <Field label="Test command">
            <input className="input font-mono" value={form.testCommand} onChange={set('testCommand')} placeholder="npm test" />
          </Field>
          <Field label="Run command">
            <input className="input font-mono" value={form.runCommand} onChange={set('runCommand')} placeholder="npm run dev" />
          </Field>
        </div>
        <Field label="Structure">
          <textarea className="input min-h-[80px]" value={form.structure} onChange={set('structure')} placeholder="Where the main modules live" />
        </Field>
        <Field label="Conventions">
          <textarea className="input min-h-[80px]" value={form.conventions} onChange={set('conventions')} placeholder="Code style, naming, how tests are written, branch rules" />
        </Field>
      </div>
    </Modal>
  );
}
