import { Router } from 'express';
import * as project from '../controllers/project.controller';
import * as task from '../controllers/task.controller';
import * as agent from '../controllers/agent.controller';
import * as quality from '../controllers/quality.controller';
import * as dashboard from '../controllers/dashboard.controller';
import * as ops from '../controllers/agent-ops.controller';
import * as jobCtl from '../controllers/job.controller';
import { workerHeartbeat } from '../middleware/worker-heartbeat';
import { bindWorkerSchema, prioritySchema, checkpointQuery, completeJobSchema, createJobSchema, listJobsQuery, nextJobQuery, registerWorkerSchema } from '../validation/job.validation';
import { requireAgentToken } from '../middleware/agent-auth';
import { upload } from '../middleware/upload';
import {
  appendLogsSchema,
  bulkTasksSchema,
  cancelApprovalSchema,
  createActivitySchema,
  createApprovalSchema,
  finishExecutionSchema,
  listApprovalsQuery,
  reportGitSchema,
  respondApprovalSchema,
  saveProfileSchema,
  saveSettingsSchema,
  createNoteSchema,
  agentNoteSchema,
  listNotesQuery,
  activitiesQuery,
  startExecutionSchema,
  waitQuery,
} from '../validation/agent-ops.validation';
import { validate } from '../middleware/validate';
import { idParams } from '../validation/common';
import { listProjectsQuery, updateProjectSchema } from '../validation/project.validation';
import { createTaskSchema, listTasksQuery, updateTaskSchema } from '../validation/task.validation';
import { createAgentSchema, listAgentsQuery, updateAgentSchema } from '../validation/agent.validation';
import {
  createErrorSchema,
  createTestSchema,
  listErrorsQuery,
  listTestsQuery,
  projectScopedQuery,
  searchQuery,
  updateErrorSchema,
} from '../validation/quality.validation';

export const api = Router();
api.use(workerHeartbeat);

// status stays at the top level for Docker and the plugin; data matches every other endpoint so the UI client can read it.
api.get('/health', (_req, res) => {
  const body = { status: 'ok', time: new Date().toISOString() };
  res.json({ ...body, data: body });
});

// Dashboard & misc
api.get('/dashboard/stats', validate({ query: projectScopedQuery }), dashboard.stats);
api.get('/search', validate({ query: searchQuery }), dashboard.search);
api.get('/notifications', dashboard.notifications);
api.get('/users/me', dashboard.me);

// Projects (POST accepts JSON or multipart/form-data with an optional "sow" file)
api.get('/projects', validate({ query: listProjectsQuery }), project.list);
api.post('/projects', upload.single('sow'), project.create);
api.get('/projects/:id', validate({ params: idParams }), project.get);
api.patch('/projects/:id', validate({ params: idParams, body: updateProjectSchema }), project.update);
api.delete('/projects/:id', validate({ params: idParams }), project.remove);
api.get('/projects/:id/activities', validate({ params: idParams, query: activitiesQuery }), project.activities);

// Documents
api.get('/projects/:id/documents', validate({ params: idParams }), project.listDocuments);
api.post('/projects/:id/documents', validate({ params: idParams }), upload.single('file'), project.uploadDocument);
api.get('/documents/:id/download', validate({ params: idParams }), project.downloadDocument);
api.delete('/documents/:id', validate({ params: idParams }), project.removeDocument);

// Tasks
api.get('/tasks', validate({ query: listTasksQuery }), task.list);
api.post('/tasks', validate({ body: createTaskSchema }), task.create);
api.get('/tasks/:id', validate({ params: idParams }), task.get);
api.patch('/tasks/:id', validate({ params: idParams, body: updateTaskSchema }), task.update);
api.delete('/tasks/:id', validate({ params: idParams }), task.remove);

// Agents
api.get('/agents', validate({ query: listAgentsQuery }), agent.list);
api.post('/agents', validate({ body: createAgentSchema }), agent.create);
api.get('/agents/:id', validate({ params: idParams }), agent.get);
api.patch('/agents/:id', validate({ params: idParams, body: updateAgentSchema }), agent.update);
api.delete('/agents/:id', validate({ params: idParams }), agent.remove);

// Git
api.get('/git/overview', validate({ query: projectScopedQuery }), quality.gitOverview);

// Tests
api.get('/tests/summary', validate({ query: projectScopedQuery }), quality.testSummary);
api.get('/tests/executions', validate({ query: listTestsQuery }), quality.listTests);
api.post('/tests/executions', validate({ body: createTestSchema }), quality.createTest);

// ───────── Agent integration (used by the AIDMP MCP server / Kiro plugin) ─────────
// Agent-only writes are protected by AGENT_API_TOKEN when it is set. Responding to approvals is a UI action.
api.get('/projects/:id/context', validate({ params: idParams }), ops.projectContext);
api.get('/projects/:id/settings', validate({ params: idParams }), ops.getSettings);
api.put('/projects/:id/settings', validate({ params: idParams, body: saveSettingsSchema }), ops.saveSettings);
api.get('/projects/:id/notes', validate({ params: idParams, query: listNotesQuery }), ops.listNotes);
api.post('/projects/:id/notes', validate({ params: idParams, body: createNoteSchema }), ops.createNote);
api.post('/projects/:id/notes/agent', requireAgentToken, validate({ params: idParams, body: agentNoteSchema }), ops.createAgentNote);
api.get('/projects/:id/profile', validate({ params: idParams }), ops.getProfile);
api.put('/projects/:id/profile', validate({ params: idParams, body: saveProfileSchema }), ops.saveProfileByUser);
api.post('/projects/:id/profile', requireAgentToken, validate({ params: idParams, body: saveProfileSchema }), ops.saveProfileByAgent);
api.post('/projects/:id/activities', requireAgentToken, validate({ params: idParams, body: createActivitySchema }), ops.createActivity);
api.get('/documents/:id/text', validate({ params: idParams }), ops.documentText);
api.post('/tasks/bulk', requireAgentToken, validate({ body: bulkTasksSchema }), ops.bulkTasks);
api.post('/agents/:id/executions', requireAgentToken, validate({ params: idParams, body: startExecutionSchema }), ops.startExecution);
api.post('/executions/:id/logs', requireAgentToken, validate({ params: idParams, body: appendLogsSchema }), ops.appendLogs);
api.post('/executions/:id/finish', requireAgentToken, validate({ params: idParams, body: finishExecutionSchema }), ops.finishExecution);
api.post('/git/activities', requireAgentToken, validate({ body: reportGitSchema }), ops.reportGit);

api.get('/approvals', validate({ query: listApprovalsQuery }), ops.listApprovals);
api.post('/approvals', requireAgentToken, validate({ body: createApprovalSchema }), ops.createApproval);
api.get('/approvals/:id', validate({ params: idParams }), ops.getApproval);
api.get('/approvals/:id/wait', validate({ params: idParams, query: waitQuery }), ops.waitApproval);
api.post('/approvals/:id/respond', validate({ params: idParams, body: respondApprovalSchema }), ops.respondApproval);
api.post('/approvals/:id/cancel', requireAgentToken, validate({ params: idParams, body: cancelApprovalSchema }), ops.cancelApproval);

// ───────── Jobs and workers (UI-driven development) ─────────
// UI starts and controls jobs; an agent session (worker) registers, long-polls for work and checks in between tasks.
api.get('/jobs', validate({ query: listJobsQuery }), jobCtl.list);
api.post('/projects/:id/jobs', validate({ params: idParams, body: createJobSchema }), jobCtl.create);
api.get('/jobs/:id', validate({ params: idParams }), jobCtl.get);
api.post('/jobs/:id/pause', validate({ params: idParams }), jobCtl.pause);
api.post('/jobs/:id/resume', validate({ params: idParams }), jobCtl.resume);
api.post('/jobs/:id/cancel', validate({ params: idParams }), jobCtl.cancel);
api.post('/jobs/:id/requeue', validate({ params: idParams }), jobCtl.requeue);
api.get('/workers', jobCtl.listWorkers);
api.patch('/workers/:id', validate({ params: idParams, body: bindWorkerSchema }), jobCtl.bindWorker);
api.get('/queue', jobCtl.queue);
api.post('/jobs/:id/priority', validate({ params: idParams, body: prioritySchema }), jobCtl.prioritize);
api.delete('/workers/:id', validate({ params: idParams }), jobCtl.removeWorker);

api.post('/workers/register', requireAgentToken, validate({ body: registerWorkerSchema }), jobCtl.registerWorker);
api.post('/workers/:id/heartbeat', requireAgentToken, validate({ params: idParams }), jobCtl.heartbeat);
api.get('/workers/:id/next', requireAgentToken, validate({ params: idParams, query: nextJobQuery }), jobCtl.nextJob);
api.get('/jobs/:id/checkpoint', requireAgentToken, validate({ params: idParams, query: checkpointQuery }), jobCtl.checkpoint);
api.post('/jobs/:id/complete', requireAgentToken, validate({ params: idParams, body: completeJobSchema }), jobCtl.complete);

// Errors
api.get('/errors', validate({ query: listErrorsQuery }), quality.listErrors);
api.post('/errors', validate({ body: createErrorSchema }), quality.createError);
api.get('/errors/:id', validate({ params: idParams }), quality.getError);
api.patch('/errors/:id', validate({ params: idParams, body: updateErrorSchema }), quality.updateError);
api.delete('/errors/:id', validate({ params: idParams }), quality.removeError);
