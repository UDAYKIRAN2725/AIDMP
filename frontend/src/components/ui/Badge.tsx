import type { ReactNode } from 'react';
import { cn, titleCase } from '../../lib/format';
import { toneDot, type Tone } from '../../lib/status';

/*
 * Every tone is a shade of green, so meaning comes from the shade, the dot and the label, never from the hue alone.
 * "red" (failed, critical) is the one solid badge: a deep green fill with white text, so it stands out among the soft tints.
 */
const toneClasses: Record<Tone, string> = {
  gray: 'border-[#d3e2d9] bg-[#eef4f0] text-[#4a6b5b]', // idle, backlog, cancelled
  blue: 'border-[#b6e2c6] bg-[#e3f5ea] text-[#17703f]', // in progress, running
  violet: 'border-[#a9ddd3] bg-[#e0f4f0] text-[#0e6d5f]', // in review, paused, planning
  amber: 'border-[#d6e39a] bg-[#f3f7da] text-[#5d7210]', // testing, queued, needs attention
  green: 'border-[#8fd6ac] bg-[#d3f1e0] text-[#0c6a3a]', // done, passed, completed
  red: 'border-[#0f4d31] bg-[#14633f] text-white', // failed, critical
  cyan: 'border-[#bfe8d6] bg-[#e9f8f1] text-[#1c7a56]', // to do, ready
};

export function Badge({ tone = 'gray', children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-2xs font-medium', toneClasses[tone], className)}>
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', tone === 'red' ? 'bg-white/90' : toneDot[tone])} />}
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
