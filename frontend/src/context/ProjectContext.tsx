import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface ProjectContextValue {
  /** Selected project id, or undefined for "All projects". Scopes dashboard, tasks, agents, git and tests. */
  projectId: string | undefined;
  setProjectId: (id: string | undefined) => void;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);
const KEY = 'aidmp.projectId';

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [projectId, setProjectId] = useState<string | undefined>(() => localStorage.getItem(KEY) ?? undefined);

  useEffect(() => {
    if (projectId) localStorage.setItem(KEY, projectId);
    else localStorage.removeItem(KEY);
  }, [projectId]);

  return <ProjectContext.Provider value={{ projectId, setProjectId }}>{children}</ProjectContext.Provider>;
}

export function useProjectScope() {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProjectScope must be used within ProjectProvider');
  return ctx;
}
