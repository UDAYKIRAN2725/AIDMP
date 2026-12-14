import { asyncHandler } from '../lib/async-handler';
import { getQuery } from '../middleware/validate';
import * as tasks from '../services/task.service';

export const list = asyncHandler(async (req, res) => {
  res.json({ data: await tasks.listTasks(getQuery(req)) });
});
export const get = asyncHandler(async (req, res) => {
  res.json({ data: await tasks.getTask(req.params.id) });
});
export const create = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await tasks.createTask(req.body) });
});
export const update = asyncHandler(async (req, res) => {
  res.json({ data: await tasks.updateTask(req.params.id, req.body) });
});
export const remove = asyncHandler(async (req, res) => {
  await tasks.deleteTask(req.params.id);
  res.status(204).end();
});
