import { asyncHandler } from '../lib/async-handler';
import { getQuery } from '../middleware/validate';
import * as git from '../services/git.service';
import * as quality from '../services/quality.service';

// Git
export const gitOverview = asyncHandler(async (req, res) => {
  res.json({ data: await git.getOverview(getQuery(req)) });
});

// Tests
export const testSummary = asyncHandler(async (req, res) => {
  res.json({ data: await quality.getTestSummary(getQuery<{ projectId?: string }>(req).projectId) });
});
export const listTests = asyncHandler(async (req, res) => {
  res.json({ data: await quality.listTestExecutions(getQuery(req)) });
});
export const createTest = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await quality.createTestExecution(req.body) });
});

// Errors
export const listErrors = asyncHandler(async (req, res) => {
  res.json({ data: await quality.listErrors(getQuery(req)) });
});
export const getError = asyncHandler(async (req, res) => {
  res.json({ data: await quality.getError(req.params.id) });
});
export const createError = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await quality.createError(req.body) });
});
export const updateError = asyncHandler(async (req, res) => {
  res.json({ data: await quality.updateError(req.params.id, req.body) });
});
export const removeError = asyncHandler(async (req, res) => {
  await quality.deleteError(req.params.id);
  res.status(204).end();
});
