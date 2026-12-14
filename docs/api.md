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

Project body: `name` (required), `description`, `status` (`PLANNING`, `READY`, `IN_PROGRESS`, `TESTING`, `COMPLETED`, `FAILED`, `ON_HOLD`), `gitRepoUrl` (http/https), `startDate`, `expectedEndDate` (ISO dates, end on or after start).

## Tasks

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/tasks?projectId=&status=&priority=&assigneeId=&search=` | |
| POST | `/tasks` | Requires `projectId` and `title` |
| GET | `/tasks/:id` | |
| PATCH | `/tasks/:id` | Partial. `dependsOnIds` replaces the whole dependency set. |
| DELETE | `/tasks/:id` | |

Task body: `title`, `description`, `acceptanceCriteria`, `status` (`BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `TESTING`, `DONE`, `FAILED`), `priority` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `assigneeId` (agent id or null), `dueDate`, `dependsOnIds[]`. Dependencies must be tasks in the same project. Self-dependencies and cycles are rejected with 400.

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
