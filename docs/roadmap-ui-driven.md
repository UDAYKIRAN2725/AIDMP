# Roadmap: UI-driven development (new products and existing projects)

Goal: start, steer and approve almost everything from the AIDMP UI, for both new products (from an SOW) and features or bugfixes on existing repositories. Kiro does the coding.

## Constraint

A web UI can't type into a Kiro IDE chat, and MCP only works one way: the agent calls tools. So control has to flip: **the agent asks AIDMP for work** instead of waiting for the user to prompt it.

## Two execution modes

| Mode | How a job starts | Pros | Cons |
| --- | --- | --- | --- |
| **IDE worker loop** | The user types one "connect" prompt in Kiro IDE. Kiro then loops: `next_job` (long wait), do the job, repeat. | Works with the IDE the user already has | The chat must stay open. Long sessions fill the context. Needs a long-running loop to be reliable. |
| **Headless runner** | A small local runner started with AIDMP launches `kiro-cli chat --v3 --no-interactive …` per job | Fully UI-driven. Can run jobs in parallel. A fresh context per job. | Needs Kiro CLI and an API key (`KIRO_API_KEY`). To verify: plan and pricing. |

## Facts verified from the Kiro docs (Dec 2026)

- Kiro CLI 3.x supports headless runs: `kiro-cli chat --v3 --no-interactive [--trust-tools=… | --trust-all-tools] "<prompt>"`.
- Headless runs support `--require-mcp-startup` (exit code 3 if an MCP server fails to start), `--output-format stream-json`, `--agent`, `--model`, and resuming a session.
- MCP servers and powers apply to CLI V3 sessions.
- There is no mid-session user input in headless mode. Human checkpoints therefore go through AIDMP approvals (tool calls), which already work this way.
- With `--trust-tools`, non-listed tools are denied in headless mode. A runner must pre-approve the `aidmp_*` tools and the needed file and shell tools.

## Phase 0: feasibility (in progress)

1. **IDE loop spike** (`aidmp-spike` skill in the plugin repo): does a Kiro IDE chat keep taking jobs unattended, how long can one tool call wait, and what happens to a growing context?
2. **Headless spike:** run one `kiro-cli chat --v3 --no-interactive` job that uses the aidmp MCP tools, and record auth requirements, MCP startup time and behavior.

Decision after Phase 0: which mode becomes the primary one, and which is the fallback.

## Status

- **Phase 0 (feasibility): done.** An unattended Kiro IDE loop took 30 of 30 jobs without any typing.
- **Phase 1 (job queue): done.** Jobs, agent sessions, pause, resume and stop from the UI.
- **Phase 2 (existing projects and features): done.** Project type (new product or existing codebase), repository analysis with an editable project profile, feature and bugfix jobs with their own branch and a pull request link, impact analysis, and an editable plan in the Inbox. AIDMP creates the tasks the user approved.
- **Phase 3 (UI control): done.** Per-project agent settings (autonomy, retry limit, branch prefixes, base branch, guidelines), notes that steer a running job, retry and skip for tasks, and a live view of progress and activity.
- **Phase 4 (reliability): done.** Heartbeats from the plugin, automatic recovery of jobs from lost sessions (attempt limit, cleanup, recovery note), run-time limit, retries while AIDMP restarts, and a project filter for sessions.
- **Phase 5 (parallel work): done, with one caveat.** Sessions pinned to a project, queue priority and a Work queue page, and a runner that starts Kiro CLI sessions for queued jobs. The runner is tested against a stand-in for `kiro-cli`, not the real one. Several agents on the same project at once is not supported.
- Later ideas are below.

## Later phases

1. **Job queue** in AIDMP: jobs, a worker registry with heartbeats, `next_job`, pause, resume and cancel.
2. **Feature development:** work requests (product build, feature, bugfix, repo analysis), a one-time repo analysis stored as a project profile, feature branches and pull requests, and an editable plan screen.
3. **UI control:** request forms, project settings (branch naming, test command, retry limit, autonomy level), retry and skip buttons, task comments the agent reads, and a live job view.
4. **Reliability:** job leases, recovery when a session dies, and run-length and cost limits.
5. **Parallelism:** several agents or runners at once.

## Risks

- Prompt injection through SOWs, feature requests and repository contents: treat them as data, and keep destructive actions behind approvals.
- Long sessions: all state lives in AIDMP, never only in the chat.
- Autonomy: a per-project setting for how much the agent does before it asks.
