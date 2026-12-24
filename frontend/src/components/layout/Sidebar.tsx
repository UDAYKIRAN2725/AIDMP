import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bot, FlaskConical, FolderKanban, GitBranch, Inbox, LayoutDashboard, ListTodo, Settings, Workflow, X } from 'lucide-react';
import { approvalsApi } from '../../api/endpoints';
import { cn } from '../../lib/format';

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/inbox', label: 'Inbox', icon: Inbox, badge: true },
  { to: '/work', label: 'Work queue', icon: Workflow },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/tasks', label: 'Tasks', icon: ListTodo },
  { to: '/agents', label: 'AI Agents', icon: Bot },
  { to: '/git', label: 'Git Activity', icon: GitBranch },
  { to: '/testing', label: 'Testing & Errors', icon: FlaskConical },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: pending } = useQuery({
    queryKey: ['approvals', { projectId: undefined, status: 'PENDING' }],
    queryFn: () => approvalsApi.list({ status: 'PENDING' }),
    refetchInterval: 5_000,
  });
  const pendingCount = pending?.length ?? 0;

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={onClose} />}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-56 flex-col border-r border-line bg-surface-1 transition-transform lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-line px-4">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-accent text-[11px] font-bold text-white">A</div>
            <div className="leading-tight">
              <div className="text-sm font-semibold text-zinc-100">AIDMP</div>
              <div className="text-2xs text-zinc-500">AI Dev Management</div>
            </div>
          </div>
          <button className="text-zinc-500 lg:hidden" onClick={onClose} aria-label="Close menu">
            <X className="h-4 w-4" />
          </button>
        </div>
        <nav className="flex-1 space-y-0.5 p-2">
          {nav.map(({ to, label, icon: Icon, end, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors',
                  isActive ? 'bg-surface-3 font-medium text-zinc-100' : 'text-zinc-400 hover:bg-surface-2 hover:text-zinc-200',
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1">{label}</span>
              {badge && pendingCount > 0 && <span className="rounded-full bg-amber-500/20 px-1.5 text-2xs font-semibold text-amber-300">{pendingCount}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-line p-3 text-2xs text-zinc-600">Agents connect via the AIDMP MCP server</div>
      </aside>
    </>
  );
}
