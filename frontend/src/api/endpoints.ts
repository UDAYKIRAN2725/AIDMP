import type {
  QueueItem,
  Note,
  ProjectSettings,
  ProjectProfile,
  Job,
  Worker,
  ApprovalRequest,
  AgentDetail,
  AgentSummary,
  DashboardStats,
  ErrorLog,
  GitOverview,
  NotificationItem,
  Project,
  ProjectActivity,
  ProjectDetail,
  ProjectDocument,
  SearchResults,
  Task,
  TestExecution,
  TestSummary,
  User,
} from '@aidmp/shared';
import { api } from './client';

export interface ProjectInput {
  name: string;
  description?: string;
  status?: string;
  kind?: string;
  gitRepoUrl?: string;
  startDate?: string;
  expectedEndDate?: string;
}

export interface TaskInput {
  projectId?: string;
  title?: string;
  description?: string | null;
  acceptanceCriteria?: string | null;
  status?: string;
  priority?: string;
  assigneeId?: string | null;
  dueDate?: string | null;
  dependsOnIds?: string[];
}

export const projectsApi = {
  list: (q?: { status?: string; search?: string }) => api.get<Project[]>('/projects', q),
  get: (id: string) => api.get<ProjectDetail>(`/projects/${id}`),
  create: (input: ProjectInput, sow?: File | null) => {
    if (!sow) return api.post<ProjectDetail>('/projects', input);
    const form = new FormData();
    for (const [k, v] of Object.entries(input)) if (v !== undefined && v !== '') form.append(k, v);
    form.append('sow', sow);
    return api.post<ProjectDetail>('/projects', form);
  },
  update: (id: string, input: Partial<ProjectInput>) => api.patch<ProjectDetail>(`/projects/${id}`, input),
  remove: (id: string) => api.delete(`/projects/${id}`),
  activities: (id: string, limit?: number) => api.get<ProjectActivity[]>(`/projects/${id}/activities`, { limit }),
  uploadDocument: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<ProjectDocument>(`/projects/${id}/documents`, form);
  },
  removeDocument: (docId: string) => api.delete(`/documents/${docId}`),
  documentUrl: (docId: string) => api.url(`/documents/${docId}/download`),
};

export const tasksApi = {
  list: (q?: { projectId?: string; status?: string; priority?: string; assigneeId?: string; search?: string }) => api.get<Task[]>('/tasks', q),
  create: (input: TaskInput) => api.post<Task>('/tasks', input),
  update: (id: string, input: TaskInput) => api.patch<Task>(`/tasks/${id}`, input),
  remove: (id: string) => api.delete(`/tasks/${id}`),
};

export const agentsApi = {
  list: (q?: { projectId?: string; status?: string; type?: string }) => api.get<AgentSummary[]>('/agents', q),
  get: (id: string) => api.get<AgentDetail>(`/agents/${id}`),
  create: (input: Record<string, unknown>) => api.post<AgentDetail>('/agents', input),
  update: (id: string, input: Record<string, unknown>) => api.patch<AgentDetail>(`/agents/${id}`, input),
  remove: (id: string) => api.delete(`/agents/${id}`),
};

export const gitApi = {
  overview: (projectId?: string) => api.get<GitOverview>('/git/overview', { projectId }),
};

export const testsApi = {
  summary: (projectId?: string) => api.get<TestSummary>('/tests/summary', { projectId }),
  executions: (q?: { projectId?: string; status?: string; limit?: number }) => api.get<TestExecution[]>('/tests/executions', q),
};

export const errorsApi = {
  list: (q?: { projectId?: string; severity?: string; resolved?: boolean; search?: string }) => api.get<ErrorLog[]>('/errors', q),
  update: (id: string, input: { resolved?: boolean; severity?: string }) => api.patch<ErrorLog>(`/errors/${id}`, input),
  remove: (id: string) => api.delete(`/errors/${id}`),
};

export const jobsApi = {
  list: (q?: { projectId?: string; status?: string; limit?: number }) => api.get<Job[]>('/jobs', q),
  start: (projectId: string, input: { type: string; title?: string; instructions?: string }) =>
    api.post<Job>(`/projects/${projectId}/jobs`, { type: input.type, title: input.title || null, instructions: input.instructions || null }),
  pause: (id: string) => api.post<Job>(`/jobs/${id}/pause`),
  resume: (id: string) => api.post<Job>(`/jobs/${id}/resume`),
  cancel: (id: string) => api.post<Job>(`/jobs/${id}/cancel`),
  requeue: (id: string) => api.post<Job>(`/jobs/${id}/requeue`),
  prioritize: (id: string, priority: 'NORMAL' | 'HIGH') => api.post<Job>(`/jobs/${id}/priority`, { priority }),
};

export const queueApi = {
  get: () => api.get<QueueItem[]>('/queue'),
};

export interface ProfileInput {
  summary: string;
  techStack?: string | null;
  structure?: string | null;
  conventions?: string | null;
  buildCommand?: string | null;
  testCommand?: string | null;
  runCommand?: string | null;
  defaultBranch?: string | null;
}

export const profileApi = {
  get: (projectId: string) => api.get<ProjectProfile | null>(`/projects/${projectId}/profile`),
  save: (projectId: string, input: ProfileInput) => api.put<ProjectProfile>(`/projects/${projectId}/profile`, input),
};

export interface SettingsInput {
  autonomy?: string;
  maxFixAttempts?: number;
  featureBranchPrefix?: string;
  bugfixBranchPrefix?: string;
  baseBranch?: string | null;
  maxRunMinutes?: number | null;
  guidelines?: string | null;
}

export const settingsApi = {
  get: (projectId: string) => api.get<ProjectSettings>(`/projects/${projectId}/settings`),
  save: (projectId: string, input: SettingsInput) => api.put<ProjectSettings>(`/projects/${projectId}/settings`, input),
};

export const notesApi = {
  list: (projectId: string, taskId?: string) => api.get<Note[]>(`/projects/${projectId}/notes`, { taskId }),
  create: (projectId: string, input: { body: string; taskId?: string | null }) =>
    api.post<Note>(`/projects/${projectId}/notes`, { body: input.body, taskId: input.taskId ?? null }),
};

export const workersApi = {
  list: () => api.get<Worker[]>('/workers'),
  remove: (id: string) => api.delete(`/workers/${id}`),
  /** Pin a session to one project (it then only takes that project's jobs), or free it with null. */
  pin: (id: string, projectId: string | null) => api.patch<Worker>(`/workers/${id}`, { projectId }),
};

export const approvalsApi = {
  list: (q?: { projectId?: string; status?: string }) => api.get<ApprovalRequest[]>('/approvals', q),
  respond: (id: string, input: { status: 'APPROVED' | 'REJECTED' | 'ANSWERED'; choice?: string | null; response?: string | null; payload?: unknown }) =>
    api.post<ApprovalRequest>(`/approvals/${id}/respond`, input),
};

export const miscApi = {
  dashboard: (projectId?: string) => api.get<DashboardStats>('/dashboard/stats', { projectId }),
  search: (q: string) => api.get<SearchResults>('/search', { q }),
  notifications: () => api.get<NotificationItem[]>('/notifications'),
  me: () => api.get<User>('/users/me'),
  health: () => api.get<{ status: string }>('/health').then((r) => r ?? { status: 'ok' }),
};
