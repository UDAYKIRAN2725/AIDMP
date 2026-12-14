import { asyncHandler } from '../lib/async-handler';
import { getQuery } from '../middleware/validate';
import * as agents from '../services/agent.service';

export const list = asyncHandler(async (req, res) => {
  res.json({ data: await agents.listAgents(getQuery(req)) });
});
export const get = asyncHandler(async (req, res) => {
  res.json({ data: await agents.getAgent(req.params.id) });
});
export const create = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await agents.createAgent(req.body) });
});
export const update = asyncHandler(async (req, res) => {
  res.json({ data: await agents.updateAgent(req.params.id, req.body) });
});
export const remove = asyncHandler(async (req, res) => {
  await agents.deleteAgent(req.params.id);
  res.status(204).end();
});
