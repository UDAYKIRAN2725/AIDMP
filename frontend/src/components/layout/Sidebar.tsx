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
      {open && <div className="fixed inset-0 z-30 bg-forest/40 backdrop-blur-[2px] lg:hidden" onClick={onClose} />}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-gradient-to-b from-forest to-forest-deep transition-transform lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-forest-bright to-emerald-600 shadow-lg shadow-black/0 ring-1 ring-white/20">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 18 12 6l6 12" />
                <path d="M8.6 13.5h6.8" />
              </svg>
            </div>
            <div className="leading-tight">
              <div className="text-[15px] font-semibold tracking-tight text-white">AIDMP</div>
              <div className="text-2xs text-forest-muted">AI Dev Management</div>
            </div>
          </div>
          <button className="text-forest-muted hover:text-white lg:hidden" onClick={onClose} aria-label="Close menu">
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-3">
          {nav.map(({ to, label, icon: Icon, end, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                  isActive ? 'bg-white/12 font-medium text-white' : 'text-forest-text hover:bg-white/8 hover:text-white',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-forest-bright" />}
                  <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-forest-bright' : 'text-forest-muted group-hover:text-forest-text')} />
                  <span className="flex-1">{label}</span>
                  {badge && pendingCount > 0 && <span className="rounded-full bg-forest-bright px-1.5 text-2xs font-semibold text-forest">{pendingCount}</span>}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mx-3 mb-4 rounded-xl bg-white/8 p-3 text-2xs leading-relaxed text-forest-muted ring-1 ring-white/10">
          <span className="font-medium text-forest-text">Agents connect through Kiro.</span> Start work from a project, steer it here.
        </div>
      </aside>
    </>
  );
}
