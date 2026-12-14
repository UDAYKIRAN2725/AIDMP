# AIDMP: AI Development Management Platform

A web application for managing software projects that will be built by AI coding agents. This is phase 1: project, document, task, agent, Git, testing and error management. Agents, Git data and test results are mock data stored in PostgreSQL. Real agent execution, GitHub/GitLab integration and SOW analysis come in later phases (see [docs/architecture.md](docs/architecture.md)).

**Stack:** React 18, Vite, TypeScript, Tailwind CSS, Lucide icons, TanStack Query and Recharts (frontend). Node.js, Express, TypeScript, Prisma, zod and pino (backend). PostgreSQL 16.

## Prerequisites

- Node.js 20 or newer, and npm 10 or newer
- Docker, used only to run PostgreSQL. Any local PostgreSQL 14+ also works; change `DATABASE_URL` to point at it.

## Run with Docker (full stack)

This is how the Kiro plugin starts AIDMP, and it's the easiest way to run it:

```bash
cp .env.example .env          # optional: change the ports, set AGENT_API_TOKEN
docker compose up -d --build
```

- UI: http://localhost:8080
- API: http://localhost:4000/api

Migrations run automatically on startup. To load the demo data on first start, set `AIDMP_SEED_DEMO_DATA=true`. Change the ports with `AIDMP_WEB_PORT` and `AIDMP_API_PORT`. Data is kept in the Docker volumes `aidmp_db-data` and `aidmp_workspaces`. Stop the stack with `docker compose down`, or add `-v` to also delete the data.

## Local development quick start

```bash
# 1. Install dependencies (also generates the Prisma client)
npm install

# 2. Configure the environment
cp .env.example .env

# 3. Start PostgreSQL. This runs the "aidmp-postgres" container on port 5433.
npm run db:up

# 4. Apply migrations and load the demo data
npm run db:deploy
npm run db:seed

# 5. Start the backend and frontend together
npm run dev
```

- Frontend: http://localhost:5173
- API: http://localhost:4000/api (health check at `/api/health`)

In development the Vite dev server proxies `/api` to the backend, so no CORS setup is needed.

### Starting each service separately

```bash
npm run dev:backend    # Express API with reload, port 4000
npm run dev:frontend   # Vite, port 5173
```

### Database container

The container is started with:

```bash
docker run -d --name aidmp-postgres \
  -e POSTGRES_USER=aidmp -e POSTGRES_PASSWORD=aidmp_dev -e POSTGRES_DB=aidmp \
  -p 5433:5432 -v aidmp_pgdata:/var/lib/postgresql/data \
  --restart unless-stopped postgres:16-alpine
```

It uses port **5433** so it doesn't conflict with any other PostgreSQL already on 5432. Data is kept in the `aidmp_pgdata` volume.

## Scripts (run from the repository root)

| Script | Purpose |
| --- | --- |
| `npm run dev` | Run the API and web app together |
| `npm run db:up` | Start, or create, the PostgreSQL container |
| `npm run db:migrate` | Create and apply a new migration after editing `prisma/schema.prisma` |
| `npm run db:deploy` | Apply existing migrations |
| `npm run db:seed` | Reset all app data and load the demo data |
| `npm run db:reset` | Drop the database, re-run migrations and seed |
| `npm run db:studio` | Open Prisma Studio |
| `npm run typecheck` | Typecheck the backend and frontend |
| `npm run build` | Typecheck the backend and build the frontend into `frontend/dist` |
| `npm run test:smoke` | API smoke test of all CRUD flows. The API must be running. |

## Verifying the installation

With the API running:

```bash
npm run test:smoke
```

The smoke test covers project, document, task (including dependencies and cycle detection), agent, test-execution and error-log CRUD, plus validation errors (400), conflicts (409), not-found (404) and cascading deletes. It cleans up the records it creates.

## Project structure

```
├── prisma/            schema.prisma, migrations/, seed.ts
├── shared/            Types and enums shared by backend and frontend
├── backend/src/
│   ├── config/        Environment loading and validation
│   ├── lib/           Prisma client, logger, errors, async handler
│   ├── middleware/    Validation, upload (multer), error handling
│   ├── validation/    zod request schemas
│   ├── routes/        REST route table
│   ├── controllers/   HTTP layer only
│   ├── services/      Business logic and data access
│   ├── integrations/  Ports for Git providers and agent runners
│   └── realtime/      Event bus, ready for a WebSocket gateway
├── frontend/src/
│   ├── api/           Typed REST client and endpoints
│   ├── components/    ui/, layout/, tasks/, ProjectForm
│   ├── context/       Selected-project scope
│   ├── lib/           Formatting and status colour maps
│   └── pages/         Dashboard, Projects, Tasks, Agents, Git, Testing, Settings
├── scripts/           smoke-test.mjs
├── docs/              architecture.md, api.md
└── workspaces/        Per-project workspaces and uploaded SOWs (gitignored)
```

## Agent integration (Kiro plugin)

AIDMP is built to be driven by a coding agent through the AIDMP MCP server, which is shipped separately as a Kiro plugin. The agent:

1. reads the project context and the SOW text (`/projects/:id/context`, `/documents/:id/text`);
2. proposes a task plan and waits for **plan approval** in the Inbox;
3. creates the tasks (`/tasks/bulk`) and works through them, reporting runs, logs, commits, test results and errors;
4. stops at **checkpoints** (decisions, questions, access requests, push approvals) until you respond in the **Inbox**.

See the "Agent integration" section of [docs/api.md](docs/api.md). Set `AGENT_API_TOKEN` to require a token for agent writes.

## Notes

- **Authentication** is not implemented yet. All requests act as the seeded demo user `alex.morgan@aidmp.dev`, so the seed must run before the API is used.
- **Project workspaces:** each project gets a folder under `WORKSPACES_DIR`. Uploaded SOW files (PDF/DOCX, up to 20 MB) are stored in its `documents/` subfolder.
- **Project selector:** the selector in the top bar scopes the Dashboard, Tasks, Agents, Git and Testing pages.
- See [docs/api.md](docs/api.md) for the endpoint reference.
