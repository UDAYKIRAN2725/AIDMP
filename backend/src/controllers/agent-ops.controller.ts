import { asyncHandler } from '../lib/async-handler';
import { getQuery } from '../middleware/validate';
import { logActivity } from '../services/activity.service';
import * as approvals from '../services/approval.service';
import * as executions from '../services/execution.service';
import { reportActivity } from '../services/git.service';
import { getProjectContext } from '../services/context.service';
import { extractDocumentText } from '../services/sow.service';
import { createTasksBulk } from '../services/task.service';

// Approvals
export const listApprovals = asyncHandler(async (req, res) => {
  res.json({ data: await approvals.listApprovals(getQuery(req)) });
});
export const getApproval = asyncHandler(async (req, res) => {
  res.json({ data: await approvals.getApproval(req.params.id) });
});
export const createApproval = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await approvals.createApproval(req.body) });
});
export const respondApproval = asyncHandler(async (req, res) => {
  res.json({ data: await approvals.respondToApproval(req.params.id, req.body) });
});
export const cancelApproval = asyncHandler(async (req, res) => {
  res.json({ data: await approvals.cancelApproval(req.params.id, req.body?.reason) });
});
export const waitApproval = asyncHandler(async (req, res) => {
  const { timeoutSec } = getQuery<{ timeoutSec: number }>(req);
  const ac = new AbortController();
  req.on('close', () => ac.abort());
  const result = await approvals.waitForApproval(req.params.id, timeoutSec, ac.signal);
  if (!res.headersSent && !ac.signal.aborted) res.json({ data: result });
});

// Executions
export const startExecution = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await executions.startExecution(req.params.id, req.body) });
});
export const appendLogs = asyncHandler(async (req, res) => {
  res.json({ data: await executions.appendLogs(req.params.id, req.body.lines) });
});
export const finishExecution = asyncHandler(async (req, res) => {
  res.json({ data: await executions.finishExecution(req.params.id, req.body) });
});

// Tasks / git / activity / documents / context
export const bulkTasks = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await createTasksBulk(req.body.projectId, req.body.tasks, req.body.actorName) });
});
export const reportGit = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await reportActivity(req.body) });
});
export const createActivity = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await logActivity({ projectId: req.params.id, ...req.body }) });
});
export const documentText = asyncHandler(async (req, res) => {
  res.json({ data: await extractDocumentText(req.params.id) });
});
export const projectContext = asyncHandler(async (req, res) => {
  res.json({ data: await getProjectContext(req.params.id) });
});
