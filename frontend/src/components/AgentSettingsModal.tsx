import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AUTONOMY_LEVELS, type AutonomyLevel, type ProjectDetail } from '@aidmp/shared';
import { settingsApi } from '../api/endpoints';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { Field } from './ui/Misc';
import { useToast } from './ui/Toast';
import { cn } from '../lib/format';

const LEVELS: Record<AutonomyLevel, { title: string; text: string }> = {
  CAUTIOUS: { title: 'Cautious', text: 'Also asks you to check the result after every task.' },
  STANDARD: { title: 'Standard', text: 'Asks for plan approval, real ambiguity, repeated failures, credentials and pushes.' },
  HANDS_OFF: { title: 'Hands-off', text: 'Decides minor choices itself. Still asks for the plan, credentials, destructive actions and pushes.' },
};

const RUN_LIMITS = [
  { value: '30', label: '30 minutes' },
  { value: '60', label: '1 hour' },
  { value: '120', label: '2 hours' },
  { value: '240', label: '4 hours' },
  { value: '480', label: '8 hours' },
];

/** The rules the agent follows on this project. It reads them with the project context and at every checkpoint. */
export function AgentSettingsModal({ project, onClose }: { project: ProjectDetail; onClose: () => void }) {
  const s = project.settings;
  const [autonomy, setAutonomy] = useState<AutonomyLevel>(s.autonomy);
  const [maxFixAttempts, setMaxFixAttempts] = useState(String(s.maxFixAttempts));
  const [featurePrefix, setFeaturePrefix] = useState(s.featureBranchPrefix);
  const [bugfixPrefix, setBugfixPrefix] = useState(s.bugfixBranchPrefix);
  const [baseBranch, setBaseBranch] = useState(s.baseBranch ?? '');
  const [maxRun, setMaxRun] = useState(s.maxRunMinutes ? String(s.maxRunMinutes) : '');
  const [guidelines, setGuidelines] = useState(s.guidelines ?? '');
  const [error, setError] = useState('');
  const qc = useQueryClient();
  const toast = useToast();

  const save = useMutation({
    mutationFn: () =>
      settingsApi.save(project.id, {
        autonomy,
        maxFixAttempts: Number(maxFixAttempts),
        featureBranchPrefix: featurePrefix,
        bugfixBranchPrefix: bugfixPrefix,
        baseBranch: baseBranch.trim() || null,
        maxRunMinutes: maxRun ? Number(maxRun) : null,
        guidelines: guidelines.trim() || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project', project.id] });
      toast.success('Settings saved. A running agent picks them up at its next checkpoint.');
      onClose();
    },
    onError: (e: Error) => setError(e.message),
  });

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Agent settings"
      description="Rules the agent follows on this project. Pushing to the remote always needs your approval."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
            Save settings
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {error && <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</div>}

        <div>
          <span className="label">How much the agent decides on its own</span>
          <div className="grid gap-2 md:grid-cols-3" role="radiogroup" aria-label="Autonomy">
            {AUTONOMY_LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={autonomy === l}
                onClick={() => setAutonomy(l)}
                className={cn('rounded-md border p-3 text-left transition-colors', autonomy === l ? 'border-accent bg-accent-muted' : 'border-line bg-surface-2 hover:border-line-strong')}
              >
                <div className="text-sm font-medium text-zinc-100">{LEVELS[l].title}</div>
                <div className="mt-1 text-2xs leading-snug text-zinc-500">{LEVELS[l].text}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Fix attempts before asking you" hint="How often it retries a failing task on its own.">
            <select className="input" value={maxFixAttempts} onChange={(e) => setMaxFixAttempts(e.target.value)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Base branch (optional)" hint="New branches start here. Empty uses the repository's default branch.">
            <input className="input font-mono" value={baseBranch} onChange={(e) => setBaseBranch(e.target.value)} placeholder="develop" />
          </Field>
          <Field label="Feature branch prefix" hint="For example feature/dark-mode-1a2b3c">
            <input className="input font-mono" value={featurePrefix} onChange={(e) => setFeaturePrefix(e.target.value)} maxLength={30} />
          </Field>
          <Field label="Bug fix branch prefix" hint="For example fix/login-error-4d5e6f">
            <input className="input font-mono" value={bugfixPrefix} onChange={(e) => setBugfixPrefix(e.target.value)} maxLength={30} />
          </Field>
        </div>

        <Field label="Run-time limit" hint="The job pauses by itself after this long, and you choose whether it goes on. Resuming starts a new window.">
          <select className="input" value={maxRun} onChange={(e) => setMaxRun(e.target.value)}>
            <option value="">No limit</option>
            {RUN_LIMITS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
            {maxRun && !RUN_LIMITS.some((o) => o.value === maxRun) && <option value={maxRun}>{maxRun} minutes</option>}
          </select>
        </Field>

        <Field label="Guidelines for the agent" hint="Standing instructions it follows on every job, for example: use pnpm, never touch /legacy, write tests with Vitest.">
          <textarea className="input min-h-[96px]" value={guidelines} onChange={(e) => setGuidelines(e.target.value)} maxLength={5000} />
        </Field>
      </div>
    </Modal>
  );
}
