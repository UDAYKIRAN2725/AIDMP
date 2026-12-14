import { AlertCircle, ArrowDown, ArrowUp, ChevronsUp, Minus } from 'lucide-react';
import type { Priority } from '@aidmp/shared';
import { cn, formatDate, titleCase } from '../../lib/format';

const priorityIcon: Record<Priority, { icon: typeof ArrowUp; className: string }> = {
  LOW: { icon: ArrowDown, className: 'text-zinc-500' },
  MEDIUM: { icon: Minus, className: 'text-sky-400' },
  HIGH: { icon: ArrowUp, className: 'text-amber-400' },
  CRITICAL: { icon: ChevronsUp, className: 'text-rose-400' },
};

export function PriorityLabel({ priority, showText = true }: { priority: Priority; showText?: boolean }) {
  const { icon: Icon, className } = priorityIcon[priority];
  return (
    <span className="inline-flex items-center gap-1 text-xs text-zinc-400" title={`${titleCase(priority)} priority`}>
      <Icon className={cn('h-3.5 w-3.5', className)} />
      {showText && titleCase(priority)}
    </span>
  );
}

export function DueDate({ iso, done }: { iso: string | null; done?: boolean }) {
  if (!iso) return <span className="text-zinc-600">—</span>;
  const overdue = !done && new Date(iso).getTime() < Date.now();
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs', overdue ? 'text-rose-400' : 'text-zinc-400')}>
      {overdue && <AlertCircle className="h-3 w-3" />}
      {formatDate(iso)}
    </span>
  );
}

export function AgentChip({ name }: { name: string | undefined }) {
  if (!name) return <span className="text-xs text-zinc-600">Unassigned</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-surface-3 text-[9px] font-semibold text-zinc-300">{name.slice(0, 2).toUpperCase()}</span>
      {name}
    </span>
  );
}
