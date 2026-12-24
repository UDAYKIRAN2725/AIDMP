import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Bell, Bot, FolderKanban, ListTodo, Menu, Search } from 'lucide-react';
import { miscApi, projectsApi } from '../../api/endpoints';
import { useProjectScope } from '../../context/ProjectContext';
import { cn, timeAgo } from '../../lib/format';

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function useClickOutside(ref: React.RefObject<HTMLElement>, onOutside: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onOutside();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, onOutside]);
}

function ProjectSelector() {
  const { projectId, setProjectId } = useProjectScope();
  const { data: projects } = useQuery({ queryKey: ['projects', {}], queryFn: () => projectsApi.list() });

  // Clear a stale selection (e.g. project deleted).
  useEffect(() => {
    if (projects && projectId && !projects.some((p) => p.id === projectId)) setProjectId(undefined);
  }, [projects, projectId, setProjectId]);

  return (
    <select
      aria-label="Current project"
      value={projectId ?? ''}
      onChange={(e) => setProjectId(e.target.value || undefined)}
      className="h-8 max-w-[220px] rounded-md border border-line bg-surface-1 px-2.5 pr-8 text-sm text-zinc-200 focus:border-accent focus:outline-none"
    >
      <option value="">All projects</option>
      {projects?.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

function GlobalSearch() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const debounced = useDebounced(q.trim());
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { setProjectId } = useProjectScope();
  useClickOutside(ref, () => setOpen(false));

  const { data, isFetching } = useQuery({ queryKey: ['search', debounced], queryFn: () => miscApi.search(debounced), enabled: debounced.length > 0 });
  const go = (to: string) => {
    setOpen(false);
    setQ('');
    navigate(to);
  };
  const empty = data && !data.projects.length && !data.tasks.length && !data.agents.length;

  return (
    <div ref={ref} className="relative w-full max-w-sm">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search projects, tasks, agents…"
        className="h-8 w-full rounded-md border border-line bg-surface-1 pl-8 pr-3 text-sm text-zinc-200 placeholder:text-zinc-500 focus:border-accent focus:outline-none"
      />
      {open && debounced && (
        <div className="absolute left-0 right-0 top-10 z-50 max-h-96 overflow-y-auto rounded-xl border border-line bg-surface-1 py-1 shadow-pop">
          {isFetching && !data && <div className="px-3 py-2 text-xs text-zinc-500">Searching…</div>}
          {empty && <div className="px-3 py-2 text-xs text-zinc-500">No results for “{debounced}”</div>}
          {data?.projects.map((p) => (
            <button key={p.id} onClick={() => go(`/projects/${p.id}`)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-3">
              <FolderKanban className="h-3.5 w-3.5 text-zinc-500" /> {p.name}
            </button>
          ))}
          {data?.tasks.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setProjectId(t.projectId);
                go(`/tasks?task=${t.id}`);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-3"
            >
              <ListTodo className="h-3.5 w-3.5 text-zinc-500" />
              <span className="font-mono text-2xs text-zinc-500">#{t.number}</span>
              <span className="truncate">{t.title}</span>
            </button>
          ))}
          {data?.agents.map((a) => (
            <button key={a.id} onClick={() => go(`/agents/${a.id}`)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-3">
              <Bot className="h-3.5 w-3.5 text-zinc-500" /> {a.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  const { data } = useQuery({ queryKey: ['notifications'], queryFn: miscApi.notifications, refetchInterval: 30_000 });
  const count = data?.length ?? 0;

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-md p-2 text-zinc-400 hover:bg-surface-2 hover:text-zinc-200" aria-label="Notifications">
        <Bell className="h-4 w-4" />
        {count > 0 && <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-semibold text-white">{count}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-50 w-80 rounded-xl border border-line bg-surface-1 shadow-pop">
          <div className="border-b border-line px-3 py-2 text-xs font-semibold text-zinc-300">Notifications</div>
          <div className="max-h-96 overflow-y-auto">
            {count === 0 && <div className="px-3 py-6 text-center text-xs text-zinc-500">You're all caught up</div>}
            {data?.map((n) => (
              <Link key={n.id} to={n.link} onClick={() => setOpen(false)} className="flex gap-2.5 border-b border-line/60 px-3 py-2.5 last:border-0 hover:bg-surface-3">
                <AlertTriangle className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', n.severity === 'CRITICAL' || n.severity === 'HIGH' ? 'text-rose-400' : 'text-amber-400')} />
                <div className="min-w-0">
                  <div className="truncate text-xs text-zinc-200">{n.title}</div>
                  <div className="text-2xs text-zinc-500">
                    {n.detail} · {timeAgo(n.createdAt)}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { data: user } = useQuery({ queryKey: ['me'], queryFn: miscApi.me, staleTime: Infinity });
  const initials = user?.name.split(' ').map((p) => p[0]).join('').slice(0, 2) ?? '··';
  return (
    <Link to="/settings" className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 hover:bg-surface-2">
      <div className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-3 text-2xs font-semibold text-zinc-200">{initials}</div>
      <div className="hidden leading-tight md:block">
        <div className="text-xs font-medium text-zinc-200">{user?.name ?? '—'}</div>
        <div className="text-2xs text-zinc-500">{user?.role.toLowerCase()}</div>
      </div>
    </Link>
  );
}

export function TopBar({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-white/80 px-4 backdrop-blur sm:px-6">
      <button className="rounded p-1.5 text-zinc-400 hover:bg-surface-2 lg:hidden" onClick={onMenu} aria-label="Open menu">
        <Menu className="h-4 w-4" />
      </button>
      <ProjectSelector />
      <div className="flex flex-1 justify-center">
        <GlobalSearch />
      </div>
      <Notifications />
      <UserMenu />
    </header>
  );
}
