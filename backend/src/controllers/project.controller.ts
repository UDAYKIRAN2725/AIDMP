import type { Request, Response } from 'express';
import fs from 'node:fs';
import { asyncHandler } from '../lib/async-handler';
import { getQuery } from '../middleware/validate';
import * as projects from '../services/project.service';
import * as documents from '../services/document.service';
import { createProjectSchema } from '../validation/project.validation';

export const list = asyncHandler(async (req: Request, res: Response) => {
  res.json({ data: await projects.listProjects(getQuery(req)) });
});

export const get = asyncHandler(async (req, res) => {
  res.json({ data: await projects.getProject(req.params.id) });
});

// Body is validated in the controller (not middleware) because multer must parse multipart first.
export const create = asyncHandler(async (req, res) => {
  const input = createProjectSchema.parse(req.body);
  const project = await projects.createProject(input, req.file);
  res.status(201).json({ data: project });
});

export const update = asyncHandler(async (req, res) => {
  res.json({ data: await projects.updateProject(req.params.id, req.body) });
});

export const remove = asyncHandler(async (req, res) => {
  await projects.deleteProject(req.params.id);
  res.status(204).end();
});

export const activities = asyncHandler(async (req, res) => {
  res.json({ data: await projects.listProjectActivities(req.params.id, getQuery<{ limit?: number }>(req).limit) });
});

// ───────── Documents ─────────

export const listDocuments = asyncHandler(async (req, res) => {
  res.json({ data: await documents.listDocuments(req.params.id) });
});

export const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'A PDF or DOCX file is required (form field "file")' } });
  }
  res.status(201).json({ data: await documents.saveDocument(req.params.id, req.file) });
});

export const downloadDocument = asyncHandler(async (req, res) => {
  const doc = await documents.getDocumentFile(req.params.id);
  res.setHeader('Content-Type', doc.mimeType === 'application/octet-stream' ? 'application/octet-stream' : doc.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(doc.originalName)}`);
  fs.createReadStream(doc.storagePath).pipe(res);
});

export const removeDocument = asyncHandler(async (req, res) => {
  await documents.deleteDocument(req.params.id);
  res.status(204).end();
});
