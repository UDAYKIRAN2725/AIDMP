import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react';
import { cn } from '../../lib/format';

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-100">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-sm text-zinc-400">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, action, children, className, bodyClassName }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn('card', className)}>
      {title && (
        <header className="flex items-center justify-between rounded-t-xl border-b border-line bg-gradient-to-r from-surface-2/70 to-transparent px-4 py-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-300">{title}</h2>
          {action}
        </header>
      )}
      <div className={cn(bodyClassName ?? 'p-4')}>{children}</div>
    </section>
  );
}

export function StatCard({ label, value, hint, icon, tone }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: string }) {
  return (
    <div className="card px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-zinc-400">{label}</div>
          <div className="mt-1.5 text-3xl font-semibold tabular-nums tracking-tight text-zinc-100">{value}</div>
        </div>
        {icon && <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-muted text-accent', tone)}>{icon}</span>}
      </div>
      {hint && <div className="mt-2 text-2xs text-zinc-400">{hint}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm">
      <AlertTriangle className="h-5 w-5 text-rose-400" />
      <p className="text-zinc-300">{error instanceof Error ? error.message : 'Something went wrong'}</p>
      {onRetry && (
        <button onClick={onRetry} className="text-xs text-accent hover:underline">
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <Inbox className="h-6 w-6 text-zinc-600" />
      <p className="text-sm font-medium text-zinc-300">{title}</p>
      {description && <p className="max-w-sm text-xs text-zinc-500">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ProgressBar({ value, className, tone = 'bg-gradient-to-r from-forest-bright to-accent' }: { value: number; className?: string; tone?: string }) {
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-surface-3', className)}>
      <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Field({ label, error, children, hint }: { label: string; error?: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-2xs text-rose-400">{error}</span> : hint ? <span className="mt-1 block text-2xs text-zinc-500">{hint}</span> : null}
    </label>
  );
}

export function Select({ value, onChange, children, className, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select value={value} onChange={onChange} className={cn('input h-8 py-0 pr-8', className)} {...rest}>
      {children}
    </select>
  );
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors',
            value === o.value ? 'bg-white text-zinc-100 shadow-sm' : 'text-zinc-400 hover:text-zinc-200',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
