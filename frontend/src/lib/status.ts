import type { AgentStatus, MergeStatus, Priority, ProjectStatus, PullRequestStatus, Severity, TaskStatus, TestStatus } from '@aidmp/shared';

export type Tone = 'gray' | 'blue' | 'violet' | 'amber' | 'green' | 'red' | 'cyan';

export const projectStatusTone: Record<ProjectStatus, Tone> = {
  PLANNING: 'violet',
  READY: 'cyan',
  IN_PROGRESS: 'blue',
  TESTING: 'amber',
  COMPLETED: 'green',
  FAILED: 'red',
  ON_HOLD: 'gray',
};

export const taskStatusTone: Record<TaskStatus, Tone> = {
  BACKLOG: 'gray',
  TODO: 'cyan',
  IN_PROGRESS: 'blue',
  IN_REVIEW: 'violet',
  TESTING: 'amber',
  DONE: 'green',
  FAILED: 'red',
  SKIPPED: 'gray',
};

export const priorityTone: Record<Priority, Tone> = { LOW: 'gray', MEDIUM: 'blue', HIGH: 'amber', CRITICAL: 'red' };

export const agentStatusTone: Record<AgentStatus, Tone> = { IDLE: 'gray', WORKING: 'blue', WAITING: 'amber', COMPLETED: 'green', FAILED: 'red' };

export const severityTone: Record<Severity, Tone> = { LOW: 'gray', MEDIUM: 'amber', HIGH: 'red', CRITICAL: 'red' };

export const testStatusTone: Record<TestStatus, Tone> = { RUNNING: 'blue', PASSED: 'green', FAILED: 'red', SKIPPED: 'gray' };

export const prStatusTone: Record<PullRequestStatus, Tone> = { DRAFT: 'gray', OPEN: 'blue', MERGED: 'violet', CLOSED: 'red' };

export const mergeStatusTone: Record<MergeStatus, Tone> = { PENDING: 'amber', CLEAN: 'green', CONFLICTS: 'red', MERGED: 'violet' };

export const jobStatusTone: Record<'QUEUED' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'FAILED' | 'CANCELLED', Tone> = {
  QUEUED: 'amber',
  RUNNING: 'blue',
  PAUSED: 'violet',
  COMPLETED: 'green',
  FAILED: 'red',
  CANCELLED: 'gray',
};

export const toneDot: Record<Tone, string> = {
  gray: 'bg-zinc-500',
  blue: 'bg-sky-400',
  violet: 'bg-violet-400',
  amber: 'bg-amber-400',
  green: 'bg-emerald-400',
  red: 'bg-rose-400',
  cyan: 'bg-cyan-400',
};

export const toneHex: Record<Tone, string> = {
  gray: '#71717a',
  blue: '#38bdf8',
  violet: '#a78bfa',
  amber: '#fbbf24',
  green: '#34d399',
  red: '#fb7185',
  cyan: '#22d3ee',
};
