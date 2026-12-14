import type { ReactNode } from 'react';
import { cn, titleCase } from '../../lib/format';
import { toneDot, type Tone } from '../../lib/status';

const toneClasses: Record<Tone, string> = {
  gray: 'border-zinc-700/80 bg-zinc-800/50 text-zinc-300',
  blue: 'border-sky-500/25 bg-sky-500/10 text-sky-300',
  violet: 'border-violet-500/25 bg-violet-500/10 text-violet-300',
  amber: 'border-amber-500/25 bg-amber-500/10 text-amber-300',
  green: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300',
  red: 'border-rose-500/25 bg-rose-500/10 text-rose-300',
  cyan: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-300',
};

export function Badge({ tone = 'gray', children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-1.5 py-0.5 text-2xs font-medium', toneClasses[tone], className)}>
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', toneDot[tone])} />}
      {children}
    </span>
  );
}

/** Badge for any enum value with a tone map. */
export function StatusBadge<T extends string>({ value, tones, dot = true }: { value: T; tones: Record<T, Tone>; dot?: boolean }) {
  return (
    <Badge tone={tones[value]} dot={dot}>
      {titleCase(value)}
    </Badge>
  );
}
