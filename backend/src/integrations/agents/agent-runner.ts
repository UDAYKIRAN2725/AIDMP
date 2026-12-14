import type { AgentStatus } from '@aidmp/shared';

/**
 * Port for executing work with a coding agent. Phase 1 has no implementation: agents are mock records
 * and executions are seeded. A later phase adds adapters (Kiro, other IDE/CLI agents, Docker sandboxes)
 * that implement this interface, keeping the app independent of any specific AI provider.
 */
export interface AgentRunRequest {
  agentId: string;
  taskId: string;
  projectId: string;
  workspacePath: string;
  instructions: string;
}

export interface AgentRunHandle {
  executionId: string;
  status: AgentStatus;
}

export interface AgentRunner {
  readonly runtime: string;
  start(request: AgentRunRequest): Promise<AgentRunHandle>;
  cancel(executionId: string): Promise<void>;
  /** Stream log lines; implementations push them to the event bus as `agent.log` events. */
  getStatus(executionId: string): Promise<AgentStatus>;
}
