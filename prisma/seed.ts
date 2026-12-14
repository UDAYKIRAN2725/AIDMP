/* Demo data. Re-runnable: wipes all app data first (development only). */
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { PrismaClient, type AgentStatus, type AgentType, type Priority, type TaskStatus, type ProjectStatus, type Severity } from '@prisma/client';

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env') });

const prisma = new PrismaClient();
const workspacesDir = path.resolve(ROOT, process.env.WORKSPACES_DIR ?? './workspaces');

const now = Date.now();
const ago = (hours: number) => new Date(now - hours * 3600_000);
const inDays = (d: number) => new Date(now + d * 86400_000);
const sha = (n: number) => (n * 2654435761 >>> 0).toString(16).padStart(8, '0') + ((n * 40503) >>> 0).toString(16).padStart(8, '0').slice(0, 0);

type TaskDef = [title: string, status: TaskStatus, priority: Priority, agent: string | null, deps?: number[], dueInDays?: number];

const projectDefs: {
  name: string;
  description: string;
  status: ProjectStatus;
  repo: string;
  start: number; // days from now
  end: number;
  tasks: TaskDef[];
}[] = [
  {
    name: 'Customer Portal Revamp',
    description: 'Rebuild the customer self-service portal with SSO, billing history and a modern design system.',
    status: 'IN_PROGRESS',
    repo: 'https://github.com/acme-corp/customer-portal',
    start: -45,
    end: 30,
    tasks: [
      ['Define design system tokens', 'DONE', 'MEDIUM', 'Atlas', [], -30],
      ['Set up authentication with SSO', 'DONE', 'HIGH', 'Nova', [], -20],
      ['Build account dashboard page', 'IN_PROGRESS', 'HIGH', 'Atlas', [0, 1], 5],
      ['Billing history table with filters', 'IN_PROGRESS', 'MEDIUM', 'Forge', [1], 7],
      ['Support ticket submission form', 'IN_REVIEW', 'MEDIUM', 'Nova', [0], 3],
      ['E2E tests for login flow', 'TESTING', 'HIGH', 'Sentinel', [1], 2],
      ['Notification preferences API', 'TODO', 'LOW', null, [1], 12],
      ['Accessibility audit fixes', 'BACKLOG', 'MEDIUM', null, [2], 20],
      ['Password reset flow', 'FAILED', 'HIGH', 'Forge', [1], -1],
      ['Performance budget and Lighthouse CI', 'BACKLOG', 'LOW', null, [], 25],
    ],
  },
  {
    name: 'Payments API Migration',
    description: 'Migrate the legacy payments service to a versioned REST API with idempotency and webhooks.',
    status: 'TESTING',
    repo: 'https://github.com/acme-corp/payments-api',
    start: -90,
    end: 10,
    tasks: [
      ['Design v2 API contract (OpenAPI)', 'DONE', 'HIGH', 'Compass', [], -70],
      ['Implement idempotency keys', 'DONE', 'CRITICAL', 'Nova', [0], -50],
      ['Webhook delivery with retries', 'DONE', 'HIGH', 'Forge', [0], -35],
      ['Refund endpoints', 'TESTING', 'HIGH', 'Probe', [1], 1],
      ['Reconciliation job', 'IN_REVIEW', 'MEDIUM', 'Lens', [2], 2],
      ['Load test at 500 rps', 'FAILED', 'CRITICAL', 'Probe', [1, 2], -2],
      ['Rate limiting middleware', 'IN_PROGRESS', 'MEDIUM', 'Nova', [0], 4],
      ['Deprecate v1 endpoints', 'TODO', 'LOW', null, [3, 4], 14],
    ],
  },
  {
    name: 'Mobile Banking App',
    description: 'Cross-platform mobile app for account overview, transfers and card controls.',
    status: 'PLANNING',
    repo: 'https://gitlab.com/acme-corp/mobile-banking',
    start: 7,
    end: 150,
    tasks: [
      ['Break down SOW into epics', 'IN_PROGRESS', 'HIGH', 'Compass', [], 3],
      ['Select navigation and state libraries', 'TODO', 'MEDIUM', 'Compass', [0], 8],
      ['Account overview screen', 'BACKLOG', 'MEDIUM', null, [1], 30],
      ['Biometric login', 'BACKLOG', 'HIGH', null, [1], 35],
      ['Card freeze and unfreeze', 'BACKLOG', 'LOW', null, [2], 50],
    ],
  },
  {
    name: 'Data Analytics Pipeline',
    description: 'Batch and streaming ingestion with a warehouse model and BI-ready marts.',
    status: 'COMPLETED',
    repo: 'https://github.com/acme-corp/analytics-pipeline',
    start: -150,
    end: -15,
    tasks: [
      ['Provision warehouse schemas', 'DONE', 'HIGH', 'Forge', [], -140],
      ['Kafka ingestion service', 'DONE', 'HIGH', 'Atlas', [0], -120],
      ['dbt models for sales mart', 'DONE', 'MEDIUM', 'Nova', [0], -100],
      ['Data quality checks', 'DONE', 'MEDIUM', 'Sentinel', [2], -80],
      ['Operational runbook', 'DONE', 'LOW', 'Compass', [], -40],
    ],
  },
  {
    name: 'Legacy CRM Integration',
    description: 'Synchronize contacts and deals between the legacy CRM and the new platform.',
    status: 'ON_HOLD',
    repo: 'https://github.com/acme-corp/crm-sync',
    start: -60,
    end: 60,
    tasks: [
      ['Map CRM entities to platform schema', 'DONE', 'HIGH', 'Compass', [], -50],
      ['Contact sync worker', 'IN_PROGRESS', 'MEDIUM', 'Echo', [0], 10],
      ['Conflict resolution rules', 'TODO', 'MEDIUM', null, [1], 20],
      ['Deal pipeline mapping', 'BACKLOG', 'LOW', null, [0], 40],
    ],
  },
  {
    name: 'Inventory Service Rewrite',
    description: 'Rewrite the inventory service in a modular architecture with event-driven stock updates.',
    status: 'FAILED',
    repo: 'https://github.com/acme-corp/inventory-service',
    start: -120,
    end: -10,
    tasks: [
      ['Event schema definitions', 'DONE', 'MEDIUM', 'Atlas', [], -100],
      ['Stock reservation logic', 'FAILED', 'CRITICAL', 'Forge', [0], -20],
      ['Warehouse transfer API', 'FAILED', 'HIGH', 'Nova', [1], -15],
      ['Backfill historical stock', 'BACKLOG', 'LOW', null, [1], 5],
    ],
  },
];

const agentDefs: { name: string; type: AgentType; status: AgentStatus; project?: string; description: string; runtime: string }[] = [
  { name: 'Atlas', type: 'DEVELOPER', status: 'WORKING', project: 'Customer Portal Revamp', description: 'Full-stack developer agent for UI and API work.', runtime: 'mock' },
  { name: 'Nova', type: 'DEVELOPER', status: 'WORKING', project: 'Payments API Migration', description: 'Backend developer agent focused on services and APIs.', runtime: 'mock' },
  { name: 'Forge', type: 'DEVELOPER', status: 'WAITING', project: 'Customer Portal Revamp', description: 'Developer agent; waits on review feedback.', runtime: 'mock' },
  { name: 'Echo', type: 'DEVELOPER', status: 'IDLE', project: 'Legacy CRM Integration', description: 'Integration developer agent.', runtime: 'mock' },
  { name: 'Sentinel', type: 'TESTER', status: 'WORKING', project: 'Customer Portal Revamp', description: 'End-to-end and regression test agent.', runtime: 'mock' },
  { name: 'Probe', type: 'TESTER', status: 'FAILED', project: 'Payments API Migration', description: 'Performance and load test agent.', runtime: 'mock' },
  { name: 'Lens', type: 'REVIEWER', status: 'COMPLETED', project: 'Payments API Migration', description: 'Code review agent enforcing style and security rules.', runtime: 'mock' },
  { name: 'Compass', type: 'PLANNER', status: 'WORKING', project: 'Mobile Banking App', description: 'Planning agent that decomposes scope into tasks.', runtime: 'mock' },
];

// Which in-progress task each active agent is on (by task title).
const currentTaskTitle: Record<string, string> = {
  Atlas: 'Build account dashboard page',
  Nova: 'Rate limiting middleware',
  Forge: 'Support ticket submission form',
  Sentinel: 'E2E tests for login flow',
  Probe: 'Load test at 500 rps',
  Compass: 'Break down SOW into epics',
};

const humans = ['Alex Morgan', 'Priya Nair', 'Jordan Lee'];
const commitMessages = [
  'feat: scaffold module structure',
  'fix: handle null response from upstream',
  'refactor: extract validation helpers',
  'test: add coverage for edge cases',
  'chore: bump dependencies',
  'feat: add pagination to list endpoints',
  'fix: correct timezone handling in reports',
  'docs: update API usage notes',
  'perf: cache frequent lookups',
  'feat: implement retry with backoff',
  'fix: resolve race condition in worker',
  'feat: add form validation messages',
];

async function main() {
  // Used by the Docker entrypoint: never wipe a database that already has projects.
  if (process.env.SEED_IF_EMPTY === 'true' && (await prisma.project.count()) > 0) {
    console.log('Database already has data; skipping demo seed.');
    return;
  }
  console.log('Resetting data…');
  await prisma.$transaction([
    prisma.approvalRequest.deleteMany(),
    prisma.projectActivity.deleteMany(),
    prisma.errorLog.deleteMany(),
    prisma.testExecution.deleteMany(),
    prisma.gitActivity.deleteMany(),
    prisma.gitRepository.deleteMany(),
    prisma.agentExecution.deleteMany(),
    prisma.taskDependency.deleteMany(),
    prisma.agent.deleteMany(),
    prisma.task.deleteMany(),
    prisma.projectDocument.deleteMany(),
    prisma.project.deleteMany(),
    prisma.user.deleteMany(),
  ]);
  await fs.rm(workspacesDir, { recursive: true, force: true });

  const user = await prisma.user.create({ data: { email: 'alex.morgan@aidmp.dev', name: 'Alex Morgan', role: 'ADMIN' } });
  await prisma.user.createMany({
    data: [
      { email: 'priya.nair@aidmp.dev', name: 'Priya Nair', role: 'MEMBER' },
      { email: 'jordan.lee@aidmp.dev', name: 'Jordan Lee', role: 'MEMBER' },
    ],
  });

  // Projects
  const projects = new Map<string, { id: string }>();
  for (const [i, def] of projectDefs.entries()) {
    const id = crypto.randomUUID();
    const workspacePath = path.join(workspacesDir, `${def.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${id.slice(0, 8)}`);
    await fs.mkdir(path.join(workspacePath, 'documents'), { recursive: true });
    await prisma.project.create({
      data: {
        id,
        name: def.name,
        description: def.description,
        status: def.status,
        gitRepoUrl: def.repo,
        startDate: inDays(def.start),
        expectedEndDate: inDays(def.end),
        workspacePath,
        ownerId: user.id,
        createdAt: ago(24 * (60 - i * 8)),
      },
    });
    projects.set(def.name, { id });
  }

  // Agents (created before tasks so tasks can be assigned)
  const agents = new Map<string, { id: string; type: AgentType; project: string | null }>();
  for (const def of agentDefs) {
    const a = await prisma.agent.create({
      data: {
        name: def.name,
        type: def.type,
        status: def.status,
        description: def.description,
        runtime: def.runtime,
        projectId: def.project ? projects.get(def.project)!.id : null,
        lastActivityAt: def.status === 'IDLE' ? ago(30) : ago(Math.random() * 3 + 0.1),
      },
    });
    agents.set(def.name, { id: a.id, type: def.type, project: def.project ?? null });
  }

  // Tasks + dependencies
  const taskIdByTitle = new Map<string, string>();
  const taskIdsByProject = new Map<string, string[]>();
  for (const def of projectDefs) {
    const projectId = projects.get(def.name)!.id;
    const ids: string[] = [];
    const posByStatus: Record<string, number> = {};
    for (const [title, status, priority, agent, , due] of def.tasks) {
      posByStatus[status] = (posByStatus[status] ?? -1) + 1;
      const t = await prisma.task.create({
        data: {
          projectId,
          title,
          status,
          priority,
          assigneeId: agent ? agents.get(agent)!.id : null,
          dueDate: due !== undefined ? inDays(due) : null,
          position: posByStatus[status],
          description: `${title}. Scope and constraints are defined in the SOW; coordinate with dependent tasks before merging.`,
          acceptanceCriteria: '- Implementation matches the SOW requirement\n- Unit and integration tests pass\n- Code review approved\n- Documentation updated',
          createdAt: ago(24 * 30),
        },
      });
      ids.push(t.id);
      taskIdByTitle.set(`${def.name}::${title}`, t.id);
    }
    taskIdsByProject.set(def.name, ids);
    for (const [i, d] of def.tasks.entries()) {
      for (const dep of d[4] ?? []) {
        await prisma.taskDependency.create({ data: { taskId: ids[i], dependsOnTaskId: ids[dep] } });
      }
    }
  }

  // Current tasks for agents
  for (const [agentName, title] of Object.entries(currentTaskTitle)) {
    const agent = agents.get(agentName)!;
    const projectName = agentDefs.find((a) => a.name === agentName)!.project!;
    // Agents may work on a task in a project other than their label (e.g. Sentinel's tests), look up by title.
    const taskId = taskIdByTitle.get(`${projectName}::${title}`) ?? [...taskIdByTitle.entries()].find(([k]) => k.endsWith(`::${title}`))?.[1];
    if (taskId) await prisma.agent.update({ where: { id: agent.id }, data: { currentTaskId: taskId } });
  }

  // Agent executions with logs
  const logsFor = (outcome: 'ok' | 'fail' | 'running', task: string) => {
    const base = ago(6).getTime();
    const line = (min: number, level: 'info' | 'warn' | 'error', message: string) => ({ ts: new Date(base + min * 60_000).toISOString(), level, message });
    const lines = [
      line(0, 'info', `Starting execution for "${task}"`),
      line(1, 'info', 'Loaded workspace and read task acceptance criteria'),
      line(3, 'info', 'Created branch and began implementation'),
      line(9, 'info', 'Running unit tests'),
    ];
    if (outcome === 'ok') lines.push(line(14, 'info', 'All checks passed'), line(15, 'info', 'Opened pull request'));
    if (outcome === 'fail') lines.push(line(12, 'warn', 'Retrying failed step (1/2)'), line(14, 'error', 'Step failed: timeout waiting for service response'));
    if (outcome === 'running') lines.push(line(11, 'info', 'Implementing remaining acceptance criteria…'));
    return lines;
  };

  for (const def of agentDefs) {
    const agent = agents.get(def.name)!;
    const projectName = def.project!;
    const projectTasks = projectDefs.find((p) => p.name === projectName)!.tasks;
    const history = projectTasks.slice(0, 4);
    for (const [i, t] of history.entries()) {
      const taskId = taskIdByTitle.get(`${projectName}::${t[0]}`)!;
      const failed = def.status === 'FAILED' && i === 0;
      const dur = (12 + i * 7) * 60_000;
      const start = ago(8 + i * 20);
      await prisma.agentExecution.create({
        data: {
          agentId: agent.id,
          taskId,
          status: failed ? 'FAILED' : 'COMPLETED',
          summary: failed ? 'Execution failed: timeout waiting for service response' : `Completed work on "${t[0]}"`,
          logs: logsFor(failed ? 'fail' : 'ok', t[0]),
          startedAt: start,
          finishedAt: new Date(start.getTime() + dur),
          durationMs: dur,
        },
      });
    }
    if (def.status === 'WORKING' || def.status === 'WAITING') {
      const title = currentTaskTitle[def.name];
      const taskId = title ? [...taskIdByTitle.entries()].find(([k]) => k.endsWith(`::${title}`))?.[1] : undefined;
      await prisma.agentExecution.create({
        data: {
          agentId: agent.id,
          taskId,
          status: def.status,
          summary: def.status === 'WAITING' ? 'Waiting for review feedback' : 'In progress',
          logs: logsFor('running', title ?? 'task'),
          startedAt: ago(0.5 + Math.random() * 2),
        },
      });
    }
    void def;
  }
  // Probe's latest execution is the failed one; make it most recent
  const probe = agents.get('Probe')!;
  await prisma.agentExecution.updateMany({ where: { agentId: probe.id, status: 'FAILED' }, data: { startedAt: ago(1.5), finishedAt: ago(1.2), durationMs: 18 * 60_000 } });

  // Git repositories and activity
  const authorsFor = (projectName: string) => [...humans.slice(0, 2), ...agentDefs.filter((a) => a.project === projectName && a.type === 'DEVELOPER').map((a) => `${a.name} (agent)`)];
  let counter = 1;
  for (const def of projectDefs) {
    const projectId = projects.get(def.name)!.id;
    const url = def.repo;
    const repo = await prisma.gitRepository.create({
      data: {
        projectId,
        url,
        name: url.replace('https://', '').split('/').slice(1).join('/'),
        provider: url.includes('gitlab') ? 'GITLAB' : 'GITHUB',
        defaultBranch: 'main',
      },
    });
    const authors = authorsFor(def.name);
    const ids = taskIdsByProject.get(def.name)!;
    const branches = ['main', 'develop', 'feature/auth-flow', 'feature/ui-components', 'fix/null-handling'];
    const commitCount = def.status === 'PLANNING' ? 3 : 14;
    for (let i = 0; i < commitCount; i++) {
      const author = authors[(i + counter) % authors.length];
      await prisma.gitActivity.create({
        data: {
          repositoryId: repo.id,
          taskId: i % 3 === 0 ? ids[i % ids.length] : null,
          type: 'COMMIT',
          title: commitMessages[(i + counter) % commitMessages.length],
          branch: branches[i % branches.length],
          sha: sha(counter++),
          authorName: author,
          additions: 8 + ((i * 37) % 180),
          deletions: (i * 13) % 60,
          occurredAt: ago(2 + i * 9 + (counter % 5)),
        },
      });
    }
    if (def.status !== 'PLANNING') {
      const prs: [string, 'OPEN' | 'MERGED' | 'DRAFT' | 'CLOSED', 'CLEAN' | 'MERGED' | 'CONFLICTS' | 'PENDING', string][] = [
        ['Add authentication flow', 'MERGED', 'MERGED', 'feature/auth-flow'],
        ['UI component library', 'OPEN', 'CLEAN', 'feature/ui-components'],
        ['Fix null handling in sync worker', 'OPEN', def.status === 'FAILED' ? 'CONFLICTS' : 'PENDING', 'fix/null-handling'],
      ];
      for (const [i, [title, prStatus, mergeStatus, branch]] of prs.entries()) {
        await prisma.gitActivity.create({
          data: {
            repositoryId: repo.id,
            type: 'PULL_REQUEST',
            title,
            branch,
            baseBranch: 'main',
            authorName: authors[i % authors.length],
            prNumber: 40 + i,
            prStatus,
            mergeStatus,
            occurredAt: ago(10 + i * 30),
          },
        });
      }
      await prisma.gitActivity.create({
        data: {
          repositoryId: repo.id,
          type: 'MERGE',
          title: 'Merge pull request #40 from feature/auth-flow',
          branch: 'main',
          sha: sha(counter++),
          authorName: authors[0],
          mergeStatus: 'MERGED',
          additions: 220,
          deletions: 31,
          occurredAt: ago(9),
        },
      });
    }
  }

  // Test executions + errors
  const suites = ['Unit tests', 'Integration tests', 'API contract tests', 'E2E (Playwright)', 'Lint & typecheck'];
  const testedProjects = projectDefs.filter((p) => p.status !== 'PLANNING');
  const failedRuns: { projectId: string; id: string; taskId: string | null; commit: string }[] = [];
  for (const def of testedProjects) {
    const projectId = projects.get(def.name)!.id;
    const ids = taskIdsByProject.get(def.name)!;
    for (let i = 0; i < 6; i++) {
      const total = 40 + ((i * 29) % 200);
      const failing = def.status === 'FAILED' ? 6 + (i % 3) : def.status === 'COMPLETED' ? 0 : i % 3 === 0 ? 2 + (i % 4) : 0;
      const status = failing > 0 ? 'FAILED' : 'PASSED';
      const taskId = ids[i % ids.length];
      const commit = sha(1000 + counter++);
      const run = await prisma.testExecution.create({
        data: {
          projectId,
          taskId,
          suiteName: suites[i % suites.length],
          status,
          totalTests: total,
          passedTests: total - failing,
          failedTests: failing,
          durationMs: 8000 + i * 4300,
          commitSha: commit,
          executedAt: ago(1 + i * 14 + Math.random() * 3),
        },
      });
      if (status === 'FAILED') failedRuns.push({ projectId, id: run.id, taskId, commit });
    }
  }

  const errorTemplates: [Severity, string, string][] = [
    ['CRITICAL', 'Unhandled exception: connection pool exhausted under load', 'Error: timeout acquiring connection\n    at Pool.acquire (db/pool.ts:88:11)\n    at processTicksAndRejections (node:internal/process/task_queues:95:5)'],
    ['HIGH', 'AssertionError: expected 200 but received 500 from POST /refunds', 'AssertionError: expected 200, got 500\n    at tests/refunds.spec.ts:42:20'],
    ['MEDIUM', 'Flaky test: login redirect did not complete within 5s', 'TimeoutError: waiting for URL /dashboard\n    at tests/e2e/login.spec.ts:17:3'],
    ['LOW', 'Deprecated API usage detected: Buffer() constructor', 'DeprecationWarning: Buffer() is deprecated\n    at utils/encoding.ts:12:5'],
    ['HIGH', 'TypeError: Cannot read properties of undefined (reading "id")', 'TypeError: Cannot read properties of undefined (reading \'id\')\n    at syncContact (sync/contact.ts:61:24)'],
    ['MEDIUM', 'Migration check failed: column "reserved_qty" missing default', 'Error: migration validation failed\n    at validate (db/migrate.ts:34:9)'],
  ];
  for (const [i, run] of failedRuns.entries()) {
    const [severity, message, stack] = errorTemplates[i % errorTemplates.length];
    await prisma.errorLog.create({
      data: {
        projectId: run.projectId,
        taskId: run.taskId,
        testExecutionId: run.id,
        commitSha: run.commit,
        severity,
        source: 'test',
        message,
        stackTrace: stack,
        resolved: i % 5 === 4,
        resolvedAt: i % 5 === 4 ? ago(2) : null,
        createdAt: ago(1 + i * 6),
      },
    });
  }
  // Agent-sourced error for Probe
  const paymentsId = projects.get('Payments API Migration')!.id;
  await prisma.errorLog.create({
    data: {
      projectId: paymentsId,
      agentId: probe.id,
      taskId: taskIdByTitle.get('Payments API Migration::Load test at 500 rps'),
      severity: 'CRITICAL',
      source: 'agent',
      message: 'Agent Probe: load test aborted, p99 latency exceeded 2000ms',
      stackTrace: 'ExecutionError: threshold breached\n    at LoadRunner.assertThresholds (runner.ts:120:11)',
      createdAt: ago(1.2),
    },
  });

  // Project activities
  const activityDefs: [string, 'USER' | 'AGENT' | 'SYSTEM', string, string, string][] = [
    ['Customer Portal Revamp', 'AGENT', 'Atlas (agent)', 'task.status_changed', 'Task "Build account dashboard page" moved to IN_PROGRESS'],
    ['Customer Portal Revamp', 'AGENT', 'Nova (agent)', 'task.status_changed', 'Task "Support ticket submission form" moved to IN_REVIEW'],
    ['Customer Portal Revamp', 'SYSTEM', 'System', 'task.status_changed', 'Task "Password reset flow" failed during execution'],
    ['Payments API Migration', 'AGENT', 'Probe (agent)', 'agent.failed', 'Load test at 500 rps failed: p99 latency threshold breached'],
    ['Payments API Migration', 'USER', 'Alex Morgan', 'project.status_changed', 'Project status changed from IN_PROGRESS to TESTING'],
    ['Payments API Migration', 'AGENT', 'Lens (agent)', 'review.completed', 'Review completed for "Webhook delivery with retries"'],
    ['Mobile Banking App', 'USER', 'Alex Morgan', 'document.uploaded', 'Uploaded SOW document "mobile-banking-sow-v2.pdf"'],
    ['Mobile Banking App', 'AGENT', 'Compass (agent)', 'task.created', 'Created planning tasks from epic breakdown'],
    ['Data Analytics Pipeline', 'USER', 'Priya Nair', 'project.status_changed', 'Project status changed from TESTING to COMPLETED'],
    ['Legacy CRM Integration', 'USER', 'Jordan Lee', 'project.status_changed', 'Project status changed from IN_PROGRESS to ON_HOLD'],
    ['Inventory Service Rewrite', 'SYSTEM', 'System', 'project.status_changed', 'Project marked FAILED after repeated task failures'],
  ];
  for (const [i, [project, actorType, actorName, action, message]] of activityDefs.entries()) {
    await prisma.projectActivity.create({
      data: { projectId: projects.get(project)!.id, actorType, actorName, action, message, createdAt: ago(0.5 + i * 3) },
    });
  }

  // Human-in-the-loop requests
  const portalId = projects.get('Customer Portal Revamp')!.id;
  const mobileId = projects.get('Mobile Banking App')!.id;
  await prisma.approvalRequest.createMany({
    data: [
      {
        projectId: mobileId,
        agentId: agents.get('Compass')!.id,
        type: 'PLAN_APPROVAL',
        title: 'Approve initial task plan (5 epics, 23 tasks)',
        description: 'Proposed breakdown of the Mobile Banking SOW:\n\n1. Foundation: navigation, state, theming\n2. Authentication: biometric login, session handling\n3. Accounts: overview, transactions\n4. Transfers: internal, external, scheduled\n5. Cards: freeze/unfreeze, limits\n\nApprove to create the tasks and start development.',
        createdAt: ago(0.4),
      },
      {
        projectId: portalId,
        agentId: agents.get('Forge')!.id,
        taskId: taskIdByTitle.get('Customer Portal Revamp::Password reset flow'),
        type: 'DECISION',
        title: 'Password reset e2e test keeps failing on email delivery',
        description: 'The SMTP sandbox rejects messages in CI. How should I proceed?',
        options: ['Mock the email provider in tests', 'Retry with a different SMTP sandbox', 'Skip this test and continue'],
        createdAt: ago(0.8),
      },
      {
        projectId: portalId,
        agentId: agents.get('Atlas')!.id,
        type: 'ACCESS_REQUEST',
        title: 'Need SSO client credentials for staging',
        description: 'Add SSO_CLIENT_ID and SSO_CLIENT_SECRET to the project .env file, then mark this as done.',
        createdAt: ago(1.1),
      },
    ],
  });

  const counts = {
    projects: await prisma.project.count(),
    tasks: await prisma.task.count(),
    agents: await prisma.agent.count(),
    executions: await prisma.agentExecution.count(),
    gitActivities: await prisma.gitActivity.count(),
    tests: await prisma.testExecution.count(),
    errors: await prisma.errorLog.count(),
  };
  console.log('Seeded:', counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
