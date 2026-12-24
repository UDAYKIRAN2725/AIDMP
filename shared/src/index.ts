/**
 * Types and constants shared by backend and frontend.
 * Enum values mirror prisma/schema.prisma. Dates are ISO strings over the wire.
 */

export const PROJECT_STATUSES = ['PLANNING', 'READY', 'IN_PROGRESS', 'TESTING', 'COMPLETED', 'FAILED', 'ON_HOLD'] as const;
export const TASK_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'TESTING', 'DONE', 'FAILED', 'SKIPPED'] as const;
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const AGENT_TYPES = ['DEVELOPER', 'TESTER', 'REVIEWER', 'PLANNER'] as const;
export const AGENT_STATUSES = ['IDLE', 'WORKING', 'WAITING', 'COMPLETED', 'FAILED'] as const;
export const GIT_PROVIDERS = ['GITHUB', 'GITLAB', 'BITBUCKET', 'OTHER'] as const;
export const PR_STATUSES = ['DRAFT', 'OPEN', 'MERGED', 'CLOSED'] as const;
export const MERGE_STATUSES = ['PENDING', 'CLEAN', 'CONFLICTS', 'MERGED'] as const;
export const TEST_STATUSES = ['RUNNING', 'PASSED', 'FAILED', 'SKIPPED'] as const;
export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type AgentType = (typeof AGENT_TYPES)[number];
export type AgentStatus = (typeof AGENT_STATUSES)[number];
export type GitProvider = (typeof GIT_PROVIDERS)[number];
export type PullRequestStatus = (typeof PR_STATUSES)[number];
export type MergeStatus = (typeof MERGE_STATUSES)[number];
export type TestStatus = (typeof TEST_STATUSES)[number];
export type Severity = (typeof SEVERITIES)[number];

export const ALLOWED_DOCUMENT_EXTENSIONS = ['.pdf', '.docx'] as const;

// ───────── DTOs ─────────

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  avatarUrl: string | null;
}

export interface ProjectDocument {
  id: string;
  projectId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export const AUTONOMY_LEVELS = ['CAUTIOUS', 'STANDARD', 'HANDS_OFF'] as const;
export type AutonomyLevel = (typeof AUTONOMY_LEVELS)[number];

/** Per-project rules the agent follows. Defaults apply until the user saves settings. */
export interface ProjectSettings {
  projectId: string;
  autonomy: AutonomyLevel;
  maxFixAttempts: number;
  featureBranchPrefix: string;
  bugfixBranchPrefix: string;
  baseBranch: string | null;
  /** Pause a running job after this many minutes. Null = no limit. */
  maxRunMinutes: number | null;
  guidelines: string | null;
}

/** A message between the user and the agent, on a task or on the whole project. */
export interface Note {
  id: string;
  projectId: string;
  taskId: string | null;
  authorType: 'USER' | 'AGENT' | 'SYSTEM';
  authorName: string;
  body: string;
  /** When the agent received a user note at a checkpoint. */
  deliveredAt: string | null;
  createdAt: string;
  task: { id: string; number: number; title: string } | null;
}

export const PROJECT_KINDS = ['NEW_PRODUCT', 'EXISTING'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

/** What the agent learned about an existing codebase. Editable by the user. */
export interface ProjectProfile {
  id: string;
  projectId: string;
  summary: string;
  techStack: string | null;
  structure: string | null;
  conventions: string | null;
  buildCommand: string | null;
  testCommand: string | null;
  runCommand: string | null;
  defaultBranch: string | null;
  analyzedByJobId: string | null;
  updatedAt: string;
}

/** One task of a proposed plan, editable in the Inbox before approval. */
export interface PlanTask {
  key: string;
  title: string;
  description?: string | null;
  acceptanceCriteria?: string | null;
  priority?: Priority;
  assigneeId?: string | null;
  dependsOnKeys?: string[];
}

export interface PlanPayload {
  tasks: PlanTask[];
  /** Filled in by AIDMP after approval: the tasks it created. */
  createdTasks?: { key: string; id: string; number: number }[];
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  kind: ProjectKind;
  gitRepoUrl: string | null;
  startDate: string | null;
  expectedEndDate: string | null;
  workspacePath: string | null;
  createdAt: string;
  updatedAt: string;
  taskCount: number;
  doneTaskCount: number;
  progress: number; // 0-100
  documentCount: number;
}

export interface ProjectDetail extends Project {
  owner: User;
  documents: ProjectDocument[];
  taskBreakdown: Record<TaskStatus, number>;
  agents: AgentSummary[];
  gitRepository: GitRepositoryInfo | null;
  profile: ProjectProfile | null;
  settings: ProjectSettings;
}

export interface AgentRef {
  id: string;
  name: string;
  type: AgentType;
}

export interface TaskRef {
  id: string;
  number: number;
  title: string;
  status: TaskStatus;
}

export interface Task {
  id: string;
  number: number;
  projectId: string;
  title: string;
  description: string | null;
  acceptanceCriteria: string | null;
  status: TaskStatus;
  priority: Priority;
  assigneeId: string | null;
  dueDate: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
  project: { id: string; name: string };
  assignee: AgentRef | null;
  dependencies: TaskRef[];
}

export interface AgentSummary {
  id: string;
  name: string;
  type: AgentType;
  status: AgentStatus;
  runtime: string;
  description: string | null;
  lastActivityAt: string | null;
  project: { id: string; name: string } | null;
  currentTask: TaskRef | null;
  executionDurationMs: number | null;
  currentExecutionStartedAt: string | null;
}

export interface LogLine {
  ts: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface AgentExecution {
  id: string;
  agentId: string;
  status: AgentStatus;
  summary: string | null;
  logs: LogLine[];
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  task: TaskRef | null;
}

export interface AgentDetail extends AgentSummary {
  executions: AgentExecution[];
  stats: { total: number; completed: number; failed: number };
}

export interface GitRepositoryInfo {
  id: string;
  projectId: string;
  projectName?: string;
  provider: GitProvider;
  url: string;
  name: string;
  defaultBranch: string;
}

export interface GitCommit {
  id: string;
  sha: string | null;
  title: string;
  branch: string;
  authorName: string;
  additions: number;
  deletions: number;
  occurredAt: string;
  repositoryName: string;
  task: TaskRef | null;
}

export interface GitPullRequest {
  id: string;
  prNumber: number | null;
  title: string;
  branch: string;
  baseBranch: string | null;
  authorName: string;
  prStatus: PullRequestStatus | null;
  mergeStatus: MergeStatus | null;
  occurredAt: string;
  repositoryName: string;
}

export interface GitBranch {
  name: string;
  repositoryName: string;
  isDefault: boolean;
  commitCount: number;
  lastCommitAt: string | null;
  lastAuthor: string | null;
  openPullRequest: boolean;
  mergeStatus: MergeStatus | null;
}

export interface GitContributor {
  name: string;
  commits: number;
  additions: number;
  deletions: number;
  lastActiveAt: string;
}

export interface GitOverview {
  repositories: GitRepositoryInfo[];
  branches: GitBranch[];
  commits: GitCommit[];
  pullRequests: GitPullRequest[];
  contributors: GitContributor[];
  mergeSummary: Record<MergeStatus, number>;
}

export interface TestExecution {
  id: string;
  projectId: string;
  suiteName: string;
  status: TestStatus;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  durationMs: number;
  commitSha: string | null;
  executedAt: string;
  project: { id: string; name: string };
  task: TaskRef | null;
}

export interface TestSummary {
  totalTests: number;
  passedTests: number;
  failedTests: number;
  successRate: number;
  executions: number;
}

export interface ErrorLog {
  id: string;
  projectId: string;
  severity: Severity;
  source: string;
  message: string;
  stackTrace: string | null;
  commitSha: string | null;
  resolved: boolean;
  resolvedAt: string | null;
  createdAt: string;
  project: { id: string; name: string };
  task: TaskRef | null;
  agent: { id: string; name: string } | null;
}

export interface ProjectActivity {
  id: string;
  projectId: string;
  actorType: 'USER' | 'AGENT' | 'SYSTEM';
  actorName: string;
  action: string;
  message: string;
  createdAt: string;
  project?: { id: string; name: string };
}

export interface DashboardStats {
  totals: {
    projects: number;
    activeProjects: number;
    completedProjects: number;
    tasks: number;
    tasksInProgress: number;
    failedTasks: number;
    activeAgents: number;
    testSuccessRate: number;
    pendingApprovals: number;
  };
  projectProgress: { id: string; name: string; status: ProjectStatus; progress: number; done: number; total: number }[];
  taskStatusBreakdown: Record<TaskStatus, number>;
  recentActivities: ProjectActivity[];
  recentCommits: GitCommit[];
  agents: AgentSummary[];
  recentErrors: ErrorLog[];
  failedTests: TestExecution[];
}

export interface SearchResults {
  projects: { id: string; name: string; status: ProjectStatus }[];
  tasks: { id: string; number: number; title: string; projectId: string; status: TaskStatus }[];
  agents: { id: string; name: string; type: AgentType }[];
}

export interface NotificationItem {
  id: string;
  kind: 'error' | 'agent' | 'task' | 'approval' | 'job';
  title: string;
  detail: string;
  severity: Severity;
  createdAt: string;
  link: string;
}

export const APPROVAL_TYPES = ['PLAN_APPROVAL', 'DECISION', 'QUESTION', 'ACCESS_REQUEST', 'PUSH_APPROVAL'] as const;
export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'ANSWERED', 'CANCELLED'] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** Human-in-the-loop request raised by an agent and answered in the Inbox. */
export interface ApprovalRequest {
  id: string;
  projectId: string;
  type: ApprovalType;
  status: ApprovalStatus;
  title: string;
  description: string | null;
  options: string[] | null;
  payload: unknown;
  choice: string | null;
  response: string | null;
  respondedBy: string | null;
  respondedAt: string | null;
  createdAt: string;
  project: { id: string; name: string };
  task: TaskRef | null;
  agent: AgentRef | null;
}

export const JOB_STATUSES = ['QUEUED', 'RUNNING', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_PRIORITIES = ['NORMAL', 'HIGH'] as const;
export type JobPriority = (typeof JOB_PRIORITIES)[number];

export const JOB_TYPES = ['BUILD_PROJECT', 'ANALYZE_REPO', 'FEATURE', 'BUGFIX'] as const;
export type JobType = (typeof JOB_TYPES)[number];

/** A coding-agent session (for example one Kiro chat) that takes jobs from AIDMP. */
export interface Worker {
  id: string;
  name: string;
  kind: string;
  workspacePath: string;
  lastSeenAt: string;
  online: boolean;
  /** The project this session is pinned to. It only takes that project's jobs. Null = any project. */
  projectId: string | null;
  project: { id: string; name: string } | null;
  currentJob: { id: string; status: JobStatus; type: JobType; project: { id: string; name: string } } | null;
}

/** A unit of work started from the UI and executed by a worker. */
export interface Job {
  id: string;
  projectId: string;
  type: JobType;
  status: JobStatus;
  priority: JobPriority;
  title: string | null;
  instructions: string | null;
  branchName: string | null;
  prUrl: string | null;
  pauseRequested: boolean;
  cancelRequested: boolean;
  summary: string | null;
  /** Times a worker picked the job up, and the limit after which a job that keeps losing its session is failed. */
  attempts: number;
  maxAttempts: number;
  /** Set when the job was recovered after its agent session was lost. */
  recoveryNote: string | null;
  /** USER, or TIME_LIMIT when the run-time limit paused the job. */
  pauseReason: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  project: { id: string; name: string };
  worker: { id: string; name: string; workspacePath: string; lastSeenAt: string; online: boolean } | null;
}

/** A waiting job with its place in line. */
export interface QueueItem {
  position: number;
  /** Idle, online sessions that could take this job. 0 means it waits until one connects or is freed. */
  eligibleSessions: number;
  job: Job;
}

/** Event envelope reserved for the future WebSocket gateway (see backend/src/realtime). */
export interface RealtimeEvent<T = unknown> {
  type: string;
  projectId?: string;
  payload: T;
  at: string;
}
