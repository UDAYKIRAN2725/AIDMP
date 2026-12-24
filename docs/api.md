# REST API

Base URL: `http://localhost:4000/api`. Successful responses are `{ "data": ... }`. Errors are `{ "error": { "code", "message", "details?" } }`.

| Status | When |
| --- | --- |
| 200 / 201 / 204 | OK / created / deleted |
| 400 | Validation failed (`VALIDATION_ERROR`, with `details[{path, message}]`), malformed JSON, bad file type |
| 404 | Resource or route not found |
| 409 | Unique conflict (for example a duplicate project name) or a relationship conflict |
| 413 | Uploaded file too large |
| 500 | Unexpected error (logged on the server) |

## Dashboard and misc

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | Liveness |
| GET | `/dashboard/stats?projectId=` | Totals, progress, activity, commits, agents, errors, failed tests |
| GET | `/search?q=` | Projects, tasks and agents |
| GET | `/notifications` | Derived from unresolved high-severity errors and failed agents and tasks |
| GET | `/users/me` | Current (demo) user |

## Projects and documents

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/projects?status=&search=` | List with task counts and progress |
| POST | `/projects` | JSON, or `multipart/form-data` with an optional `sow` file |
| GET | `/projects/:id` | Detail: documents, task breakdown, agents, repository |
| PATCH | `/projects/:id` | Partial update. Clear a field by sending `""` or `null`. |
| DELETE | `/projects/:id` | Cascades to tasks, documents, tests, errors and activity, and removes the workspace |
| GET | `/projects/:id/activities` | Activity feed |
| GET | `/projects/:id/documents` | List documents |
| POST | `/projects/:id/documents` | `multipart/form-data`, field `file` (PDF/DOCX) |
| GET | `/documents/:id/download` | File download |
| DELETE | `/documents/:id` | Deletes the record and the file |

Project body: `name` (required), `description`, `status` (`PLANNING`, `READY`, `IN_PROGRESS`, `TESTING`, `COMPLETED`, `FAILED`, `ON_HOLD`), `kind` (`NEW_PRODUCT` default, or `EXISTING`: an existing codebase, which requires `gitRepoUrl`), `gitRepoUrl` (http/https), `startDate`, `expectedEndDate` (ISO dates, end on or after start).

## Tasks

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/tasks?projectId=&status=&priority=&assigneeId=&search=` | |
| POST | `/tasks` | Requires `projectId` and `title` |
| GET | `/tasks/:id` | |
| PATCH | `/tasks/:id` | Partial. `dependsOnIds` replaces the whole dependency set. |
| DELETE | `/tasks/:id` | |

Task body: `title`, `description`, `acceptanceCriteria`, `status` (`BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `TESTING`, `DONE`, `FAILED`, `SKIPPED`), `priority` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `assigneeId` (agent id or null), `dueDate`, `dependsOnIds[]`. Dependencies must be tasks in the same project. Self-dependencies and cycles are rejected with 400.

## Agents

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/agents?projectId=&status=&type=` | Summary with current task and execution duration |
| POST | `/agents` | `name`, `type` (`DEVELOPER`, `TESTER`, `REVIEWER`, `PLANNER`), `runtime`, `projectId`, `description` |
| GET | `/agents/:id` | Detail with execution history, logs and stats |
| PATCH | `/agents/:id` | For example `status` (`IDLE`, `WORKING`, `WAITING`, `COMPLETED`, `FAILED`) |
| DELETE | `/agents/:id` | Assigned tasks become unassigned |

## Git

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/git/overview?projectId=` | Repositories, branches, commits, pull requests, contributors, merge summary |

## Agent integration

The AIDMP MCP server (the Kiro plugin) uses these endpoints. Routes marked 🔒 require `Authorization: Bearer <AGENT_API_TOKEN>` when that variable is set.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/projects/:id/context` | One-call snapshot: project, documents, tasks with dependencies, pending approvals |
| GET | `/documents/:id/text` | Plain text extracted from a PDF/DOCX SOW (up to 200k characters) |
| POST 🔒 | `/tasks/bulk` | `{ projectId, actorName?, tasks: [{ key, title, description?, acceptanceCriteria?, status?, priority?, assigneeId?, dueDate?, dependsOnKeys[], dependsOnIds[] }] }`. Created atomically. Cycles and unknown keys are rejected. |
| POST 🔒 | `/agents/:id/executions` | Start a run, `{ taskId?, summary? }`. The agent becomes WORKING on the task, and any run it left open is closed as FAILED. |
| POST 🔒 | `/executions/:id/logs` | `{ lines: [{ level: info, warn or error, message }] }` (1–200 lines per call) |
| POST 🔒 | `/executions/:id/finish` | `{ status: COMPLETED or FAILED, summary? }`. Records the duration and sets the agent to IDLE or FAILED. |
| POST 🔒 | `/git/activities` | Report a commit (needs `sha`), pull request (needs `prNumber`) or merge |
| POST 🔒 | `/projects/:id/activities` | Add an activity-feed entry |

### Jobs and workers (UI-driven development)

The user starts and controls a build from the UI. An agent session (a **worker**, for example one Kiro chat) takes the job. Routes marked 🔒 are agent-only and need the token when `AGENT_API_TOKEN` is set. Agent requests may carry `X-AIDMP-Worker: <workerId>`, which counts as a heartbeat. A worker with no heartbeat for 3 minutes is shown as offline.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/projects/:id/jobs` | UI: queue work. Body `{ type, title?, instructions? }`. Types: `BUILD_PROJECT` (needs an SOW document), `ANALYZE_REPO` (needs `gitRepoUrl`), `FEATURE` and `BUGFIX` (need `gitRepoUrl`, `title` and `instructions`; a branch name like `feature/add-dark-mode-1a2b3c` or `fix/...` is generated). Only one active job per project (409). |
| GET | `/jobs?projectId=&status=&limit=` | Job list with the project and worker |
| GET | `/jobs/:id` | |
| POST | `/jobs/:id/pause` | UI: ask the agent to pause. It pauses at its next checkpoint. |
| POST | `/jobs/:id/resume` | UI: resume a paused job |
| POST | `/jobs/:id/cancel` | UI: a queued job, or one whose agent is offline, is cancelled at once. Otherwise the agent is told to stop at its next checkpoint. |
| POST | `/jobs/:id/requeue` | UI: give a job whose agent went offline back to the queue |
| POST | `/jobs/:id/priority` | UI: `{ priority: NORMAL or HIGH }` for a **queued** job (409 otherwise). HIGH jobs are picked up before NORMAL ones. |
| GET | `/queue` | Waiting jobs in pickup order: `[{ position, eligibleSessions, job }]`. `eligibleSessions` counts idle, online sessions that could take the job. |
| GET | `/workers` | Agent sessions with `online`, their pinned project and their current job |
| PATCH | `/workers/:id` | UI: `{ projectId }` pins a session to one project, or `null` frees it. Applies to a waiting long-poll too. |
| DELETE | `/workers/:id` | Remove a session. Refused (409) while it has an active job. |
| POST 🔒 | `/workers/register` | `{ name, workspacePath?, kind?, heartbeatSec?, projectId? }`. `projectId` pins the session to one project (omit it to keep an existing pin, `null` removes it). The same name and workspace always map to the same worker, so a new chat in the same folder gets its unfinished job back. `heartbeatSec` (1 to 300) is how often the session promises to ping `/heartbeat`. |
| POST 🔒 | `/workers/:id/heartbeat` | Keep-alive, sent by the plugin on a timer. 404 means AIDMP no longer knows the session, so the plugin registers again. |
| GET 🔒 | `/workers/:id/next?timeoutSec=50&projectId=` | Long-poll (max 55 s). Returns `{ job, resumed, settings }`. `job` is `null` when nothing arrived: call again. A returned job is RUNNING and assigned to this worker, and carries `attempt`, `maxAttempts` and `recoveryNote`. `projectId` limits the pickup to one project's jobs. |
| GET 🔒 | `/jobs/:id/checkpoint?timeoutSec=30` | Returns `{ action: continue, settings, newNotes }`, `{ action: stop, reason }`, or, while the job is paused, `{ action: paused }` after waiting. Resuming wakes a waiting call immediately. `newNotes` are the user's notes written since the last checkpoint (each is delivered once). Notes and settings changes wait while the job is paused. |
| POST 🔒 | `/jobs/:id/complete` | `{ status: COMPLETED, FAILED or CANCELLED, summary?, prUrl? }`. `prUrl` (http/https) is the pull request an agent opened for a feature or bugfix. |

### Parallel work: several sessions at once

- **Different projects run side by side**, one job per project at a time. Any number of sessions can be connected; each takes the next job it is allowed to.
- **Queue order:** `HIGH` priority first, then oldest first. `POST /projects/:id/jobs` also accepts `priority`.
- **Pinning:** a session pinned to a project only ever takes that project's jobs (enforced by AIDMP, not by the agent). Without a pin it takes any project's job, optionally filtered by the `projectId` query parameter of `/workers/:id/next`.
- **Sessions started by the runner** are named `Runner: <project>`, have `kind: kiro-cli`, and are pinned to their project (see the plugin's README).
- **Not supported:** two agents working on the same project at the same time. They would edit the same branch and collide.

### Reliability: lost sessions, recovery and time limits

**Online or lost.** A session that sends heartbeats counts as offline after 3 missed beats, but never sooner than 60 seconds. A session that doesn't (an older plugin) counts as offline after 180 seconds without any request. Any agent request with the `X-AIDMP-Worker` header also counts as a sign of life.

**Recovery.** Every 30 seconds AIDMP looks for `RUNNING` or `PAUSED` jobs whose session has been offline for another 120 seconds (the grace period). For each one it:
- **cancels** the job if the user had asked to stop it;
- **fails** it if it was already picked up 3 times (`MAX_JOB_ATTEMPTS`), so a job that keeps losing its session can't loop forever;
- otherwise **requeues** it with a `recoveryNote`. A paused job stays pause-requested, so the next session pauses at its first checkpoint.

Recovery also resets tasks left `IN_PROGRESS`, `IN_REVIEW` or `TESTING` to `TO DO`, closes executions the dead session left open (as `FAILED`), sets the project's `WORKING`/`WAITING` agents back to `IDLE`, and writes an activity entry. `POST /jobs/:id/requeue` does the same by hand, even if the automatic attempts are used up, and is refused while the session is still online (409). A job that fails this way appears in notifications for a day.

**Two guards against false alarms.** After AIDMP starts, nothing is recovered until sessions have had time to check in. If the check detects that the clock jumped (the computer was asleep), it pauses again for the same time.

**Run-time limit.** The project setting `maxRunMinutes` pauses a running job at its next checkpoint once it has run that long: `status` becomes `PAUSED` with `pauseReason: TIME_LIMIT`. Resuming starts a fresh window. A pause from the user has `pauseReason: USER`.

**Decisions made while nobody listened.** `GET /projects/:id/context` includes `recentDecisions`: the approvals answered in the last 24 hours, so a new session sees answers the previous one never received.

| Variable | Default | Meaning |
| --- | --- | --- |
| `WORKER_ONLINE_WINDOW_SEC` | 180 | Offline threshold for sessions without heartbeats |
| `WORKER_MIN_WINDOW_SEC` | 60 | Lower bound of the offline threshold for sessions with heartbeats |
| `RECOVERY_GRACE_SEC` | 120 | Extra time offline before a job is recovered |
| `REAPER_INTERVAL_SEC` | 30 | How often recovery runs. `0` turns automatic recovery off. |
| `MAX_JOB_ATTEMPTS` | 3 | Pickups before a job whose session keeps getting lost is failed |

### Agent settings and notes (steering from the UI)

**Settings** are per-project rules the agent follows. A project without saved settings uses the defaults. The agent receives them in `GET /workers/:id/next`, in every `continue` checkpoint, and in `GET /projects/:id/context`.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/projects/:id/settings` | `{ autonomy, maxFixAttempts, featureBranchPrefix, bugfixBranchPrefix, baseBranch, guidelines }` with defaults applied |
| PUT | `/projects/:id/settings` | Partial update. `autonomy`: `CAUTIOUS`, `STANDARD` (default) or `HANDS_OFF`. `maxFixAttempts`: 1 to 5 (default 2). Prefixes: lowercase letters, numbers, `.`, `-`, `_` and `/` (defaults `feature` and `fix`); new feature and bugfix jobs use them for the branch name. `baseBranch`: a valid branch name, or `""` to clear. `maxRunMinutes`: 1 to 1440, or `null`/`""` for no limit (see Reliability). `guidelines`: standing instructions, up to 5000 characters. |

**Notes** are messages between the user and the agent, on a task or on the whole project. A user note reaches the agent at its next job checkpoint, exactly once.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/projects/:id/notes?taskId=&limit=` | The thread, oldest first. User notes show `deliveredAt` once the agent has them. |
| POST | `/projects/:id/notes` | UI: `{ body, taskId? }`. The task must belong to the project. |
| POST 🔒 | `/projects/:id/notes/agent` | Agent reply or record: `{ body, taskId?, actorName? }`. Agent notes are never delivered back to the agent. |

A task can have the status `SKIPPED`: the user decided it won't be done. Skipped tasks don't count towards project progress, and the user can set the task back to `TODO` to retry it. `GET /projects/:id/activities?limit=` returns the newest activity entries.

### Project profile (existing codebases)

What the agent learned about a repository. An `ANALYZE_REPO` job writes it, the user can edit it, and `FEATURE` and `BUGFIX` jobs read it (it is included in `GET /projects/:id` and `GET /projects/:id/context`).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/projects/:id/profile` | The profile, or `null` |
| PUT | `/projects/:id/profile` | UI edit. `{ summary (required), techStack?, structure?, conventions?, buildCommand?, testCommand?, runCommand?, defaultBranch? }` |
| POST 🔒 | `/projects/:id/profile` | Agent: same body plus `jobId?` |

### Approvals (human-in-the-loop)

Agents raise a request, then wait. The user answers in the UI **Inbox**.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/approvals?projectId=&status=` | |
| POST 🔒 | `/approvals` | `{ projectId, type, title, description?, options?: string[], payload?, taskId?, agentId? }`. The agent becomes WAITING. |
| GET | `/approvals/:id` | |
| GET | `/approvals/:id/wait?timeoutSec=55` | Long-poll. Returns as soon as the request is no longer PENDING, or after the timeout (max 120 s) with its current state. Call it again until it isn't PENDING. |
| POST | `/approvals/:id/respond` | UI action: `{ status: APPROVED, REJECTED or ANSWERED, choice?, response? }`. A `choice` must be one of `options`. ANSWERED needs a choice or a response. Responding to a request that's already handled returns 409. |
| POST 🔒 | `/approvals/:id/cancel` | `{ reason? }` |

Types: `PLAN_APPROVAL` (a task plan), `DECISION` (pick one option or give instructions), `QUESTION` (free-text answer), `ACCESS_REQUEST` (the user provides credentials outside AIDMP, for example in `.env`, then marks it done), `PUSH_APPROVAL` (before pushing or merging to the remote).

**Editable plans.** A `PLAN_APPROVAL` can carry a structured plan in `payload`: `{ tasks: [{ key, title, description?, acceptanceCriteria?, priority?, assigneeId?, dependsOnKeys? }] }`. The Inbox shows it as an editor. When the user approves, the (possibly edited) plan is sent in `POST /approvals/:id/respond` as `payload`, and **AIDMP creates exactly those tasks itself**. The created tasks are returned in `payload.createdTasks` (`[{ key, id, number }]`), which `GET /approvals/:id/wait` also returns. Approving a plan with no tasks, an invalid plan or a dependency cycle returns 400 and the request stays pending. A plan with only a text description is approved as is, and the agent creates the tasks.

## Tests and errors

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/tests/summary?projectId=` | Totals and success rate |
| GET | `/tests/executions?projectId=&status=&limit=` | |
| POST | `/tests/executions` | Report a run. `passedTests + failedTests <= totalTests`. |
| GET | `/errors?projectId=&severity=&resolved=&search=&limit=` | |
| POST | `/errors` | `projectId`, `message`, `severity`, `source`, and optional task, agent, test execution and commit |
| GET | `/errors/:id` | |
| PATCH | `/errors/:id` | `resolved`, `severity` |
| DELETE | `/errors/:id` | |
