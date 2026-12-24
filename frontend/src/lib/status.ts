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

// Every tone is a shade of green: leaf, sea, lime, emerald, deep forest, mint.
export const toneDot: Record<Tone, string> = {
  gray: 'bg-[#9bb5a7]',
  blue: 'bg-[#3dbb78]',
  violet: 'bg-[#1f9d8a]',
  amber: 'bg-[#a9c23d]',
  green: 'bg-[#17a05d]',
  red: 'bg-[#0f5a38]',
  cyan: 'bg-[#7fd6b0]',
};

export const toneHex: Record<Tone, string> = {
  gray: '#9bb5a7',
  blue: '#3dbb78',
  violet: '#1f9d8a',
  amber: '#a9c23d',
  green: '#17a05d',
  red: '#0f5a38',
  cyan: '#7fd6b0',
};
