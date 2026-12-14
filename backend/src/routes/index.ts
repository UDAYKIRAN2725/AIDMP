import { Router } from 'express';
import * as project from '../controllers/project.controller';
import * as task from '../controllers/task.controller';
import * as agent from '../controllers/agent.controller';
import * as quality from '../controllers/quality.controller';
import * as dashboard from '../controllers/dashboard.controller';
import { upload } from '../middleware/upload';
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

api.get('/health', (_req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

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
api.get('/projects/:id/activities', validate({ params: idParams }), project.activities);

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

// Errors
api.get('/errors', validate({ query: listErrorsQuery }), quality.listErrors);
api.post('/errors', validate({ body: createErrorSchema }), quality.createError);
api.get('/errors/:id', validate({ params: idParams }), quality.getError);
api.patch('/errors/:id', validate({ params: idParams, body: updateErrorSchema }), quality.updateError);
api.delete('/errors/:id', validate({ params: idParams }), quality.removeError);
