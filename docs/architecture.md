# Architecture

## Overview

```
React SPA (Vite) ──REST /api──▶ Express API ──Prisma──▶ PostgreSQL
                                   │
                                   ├─ services/       business logic
                                   ├─ integrations/   ports for Git providers and agent runners
                                   └─ realtime/       in-process event bus
```

The app is a single API and a single SPA. There are no microservices. Shared DTO types and enums live in `shared/` and are imported by both sides.

## Backend layers

- **routes/** maps HTTP paths to controllers and attaches the `validate()` middleware with zod schemas from `validation/`.
- **controllers/** contain only HTTP handling: they read the request, call a service and shape the response.
- **services/** hold business logic and Prisma access. They throw `AppError` (`lib/errors.ts`) for expected failures.
- **middleware/error-handler.ts** maps errors to HTTP responses in one place. That covers zod (400), AppError, Prisma P2002 (409), P2025 (404), P2003 (409) and multer.
- **config/env.ts** validates environment variables at startup and exits if any are invalid.
- **lib/logger.ts** uses pino with request logging (`pino-http`), and pretty-prints in development.

## Data model

Prisma models in `prisma/schema.prisma`: `User`, `Project`, `ProjectDocument`, `Task`, `TaskDependency`, `Agent`, `AgentExecution`, `GitRepository`, `GitActivity`, `TestExecution`, `ErrorLog`, `ProjectActivity`.

- UUID primary keys, plus `createdAt` and `updatedAt` timestamps.
- Indexes on foreign keys and on common filters such as status, project and time.
- Cascades: deleting a project removes its tasks, documents, repository, tests, errors and activity. Deleting an agent or task sets references to it to null where that makes sense.
- Extra CHECK constraints are added in the initial migration: no self-dependency, ordered project dates, valid test counts, and non-negative sizes and durations.
- Dependency cycles are rejected in `task.service.ts`.

## Agent integration and human-in-the-loop

```
Kiro IDE ──MCP──▶ AIDMP MCP server (plugin) ──REST──▶ AIDMP API ◀── UI (Inbox)
```

- Kiro does the development work. AIDMP is the system of record and the control surface.
- Agents report through agent endpoints: bulk task plans, execution start, logs and finish, commits and pull requests, tests, errors and activity. These are protected by `AGENT_API_TOKEN` when it is set (`middleware/agent-auth.ts`).
- **Checkpoints:** the agent creates an `ApprovalRequest` (`PLAN_APPROVAL`, `DECISION`, `QUESTION`, `ACCESS_REQUEST` or `PUSH_APPROVAL`). It then long-polls `GET /approvals/:id/wait`, which returns at most 120 s later and is called repeatedly. The user answers in the Inbox, and that response wakes the long-poll immediately through the in-process event bus.
- Responses use a conditional update, so two people answering at the same time can't both win.
- Secrets are never collected by AIDMP. Access requests tell the user to put credentials in the project's `.env`.

## Docker

`docker-compose.yml` runs three services: `db` (Postgres 16), `api` (runs `prisma migrate deploy`, optionally seeds an empty database, then starts the API, with a health check) and `web` (nginx serving the built SPA and proxying `/api`). Ports are bound to 127.0.0.1 and configured with `AIDMP_API_PORT` and `AIDMP_WEB_PORT`.

## Extension points for later phases

| Future capability | Where it plugs in |
| --- | --- |
| Coding-agent execution (Kiro or other agents) | Implement `AgentRunner` in `backend/src/integrations/agents/agent-runner.ts`. `Agent.runtime` is a free-form, provider-neutral string. Runners write `AgentExecution` rows and publish `agent.*` events. |
| GitHub/GitLab | Implement `GitProviderClient` (`integrations/git/git-provider.ts`) and return it from `getGitProvider()` in `git.service.ts`. Webhooks can write `GitActivity` rows. |
| Real-time monitoring | Attach a WebSocket server to the `http.Server` in `server.ts` and forward `eventBus.subscribe()` events. Services already publish `task.*`, `project.*`, `agent.*`, `test.*` and `error.*` events. On the frontend, invalidate TanStack Query keys when events arrive. |
| SOW-to-task generation | Read the stored files from `ProjectDocument.storagePath`, then create tasks through `task.service.createTask` so validation and activity logging are reused. |
| Automated testing / CI | `POST /tests/executions` and `POST /errors` already accept results from external runners. |
| Docker-based execution | Each project already has an isolated `workspacePath` for runners to mount. |
| Authentication | Replace `getCurrentUser()` in `user.service.ts` with a request-scoped user from auth middleware. |
