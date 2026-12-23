import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { PRIORITIES, type PlanTask } from '@aidmp/shared';
import { cn, titleCase } from '../lib/format';

/** Reads a plan out of an approval payload. Returns null for a free-text plan with no structured tasks. */
export function readPlan(payload: unknown): PlanTask[] | null {
  const tasks = (payload as { tasks?: unknown } | null)?.tasks;
  if (!Array.isArray(tasks)) return null;
  return tasks.map((t) => ({
    key: String(t.key),
    title: String(t.title ?? ''),
    description: t.description ?? '',
    acceptanceCriteria: t.acceptanceCriteria ?? '',
    priority: t.priority ?? 'MEDIUM',
    assigneeId: t.assigneeId ?? null,
    dependsOnKeys: Array.isArray(t.dependsOnKeys) ? t.dependsOnKeys.map(String) : [],
  }));
}

export function planError(plan: PlanTask[]): string | null {
  if (plan.length === 0) return 'The plan needs at least one task.';
  if (plan.some((t) => !t.title.trim())) return 'Every task needs a title.';
  return null;
}

/** Editable task plan: rename, reprioritise, reorder, remove, add, and change dependencies. */
export function PlanEditor({ value, onChange }: { value: PlanTask[]; onChange: (plan: PlanTask[]) => void }) {
  const [open, setOpen] = useState<string | null>(null);

  const update = (key: string, patch: Partial<PlanTask>) => onChange(value.map((t) => (t.key === key ? { ...t, ...patch } : t)));
  const remove = (key: string) =>
    onChange(value.filter((t) => t.key !== key).map((t) => ({ ...t, dependsOnKeys: (t.dependsOnKeys ?? []).filter((k) => k !== key) })));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const add = () => {
    let n = value.length + 1;
    while (value.some((t) => t.key === `t${n}`)) n++;
    const key = `t${n}`;
    onChange([...value, { key, title: '', description: '', acceptanceCriteria: '', priority: 'MEDIUM', dependsOnKeys: [] }]);
    setOpen(key);
  };
  const toggleDep = (key: string, dep: string) => {
    const t = value.find((x) => x.key === key)!;
    const has = (t.dependsOnKeys ?? []).includes(dep);
    update(key, { dependsOnKeys: has ? (t.dependsOnKeys ?? []).filter((k) => k !== dep) : [...(t.dependsOnKeys ?? []), dep] });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-2xs font-medium uppercase tracking-wide text-zinc-500">Proposed tasks ({value.length}). Edit anything before you approve.</span>
        <button type="button" onClick={add} className="inline-flex items-center gap-1 text-xs text-accent hover:underline">
          <Plus className="h-3 w-3" /> Add task
        </button>
      </div>
      <div className="divide-y divide-line rounded-md border border-line bg-surface-0">
        {value.map((t, i) => {
          const isOpen = open === t.key;
          const others = value.filter((o) => o.key !== t.key);
          return (
            <div key={t.key}>
              <div className="flex items-center gap-2 px-2 py-1.5">
                <button type="button" onClick={() => setOpen(isOpen ? null : t.key)} className="text-zinc-500 hover:text-zinc-300" aria-label={isOpen ? 'Collapse task' : 'Expand task'}>
                  {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                <span className="w-6 shrink-0 text-right font-mono text-2xs text-zinc-500">{i + 1}</span>
                <input
                  value={t.title}
                  onChange={(e) => update(t.key, { title: e.target.value })}
                  placeholder="Task title"
                  maxLength={200}
                  aria-label={`Title of task ${i + 1}`}
                  className={cn('input h-7 flex-1 py-0', !t.title.trim() && 'border-rose-500/60')}
                />
                <select value={t.priority ?? 'MEDIUM'} onChange={(e) => update(t.key, { priority: e.target.value as PlanTask['priority'] })} aria-label={`Priority of task ${i + 1}`} className="input h-7 w-28 py-0 text-xs">
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {titleCase(p)}
                    </option>
                  ))}
                </select>
                {(t.dependsOnKeys?.length ?? 0) > 0 && <span className="shrink-0 text-2xs text-zinc-500">needs {t.dependsOnKeys!.length}</span>}
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-30" aria-label="Move up">
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === value.length - 1} className="rounded p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-30" aria-label="Move down">
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => remove(t.key)} className="rounded p-1 text-zinc-500 hover:text-rose-400" aria-label="Remove task">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {isOpen && (
                <div className="space-y-3 border-t border-line bg-surface-1 px-4 py-3">
                  <label className="block">
                    <span className="label">Description</span>
                    <textarea className="input min-h-[64px]" value={t.description ?? ''} onChange={(e) => update(t.key, { description: e.target.value })} maxLength={10000} />
                  </label>
                  <label className="block">
                    <span className="label">Acceptance criteria</span>
                    <textarea className="input min-h-[64px] font-mono text-xs" value={t.acceptanceCriteria ?? ''} onChange={(e) => update(t.key, { acceptanceCriteria: e.target.value })} maxLength={10000} />
                  </label>
                  <div>
                    <span className="label">Depends on</span>
                    {others.length === 0 ? (
                      <p className="text-2xs text-zinc-500">No other tasks.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {others.map((o) => {
                          const on = (t.dependsOnKeys ?? []).includes(o.key);
                          return (
                            <button
                              type="button"
                              key={o.key}
                              onClick={() => toggleDep(t.key, o.key)}
                              className={cn('max-w-[220px] truncate rounded border px-2 py-0.5 text-2xs', on ? 'border-accent bg-accent-muted text-zinc-100' : 'border-line bg-surface-2 text-zinc-400 hover:border-line-strong')}
                              title={o.title}
                            >
                              {value.indexOf(o) + 1}. {o.title || '(untitled)'}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
