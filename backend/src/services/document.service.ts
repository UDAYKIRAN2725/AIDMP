import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../lib/prisma';
import { notFound } from '../lib/errors';
import { logActivity } from './activity.service';
import { getCurrentUser } from './user.service';

const toDto = (d: { id: string; projectId: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: Date }) => ({
  id: d.id,
  projectId: d.projectId,
  originalName: d.originalName,
  mimeType: d.mimeType,
  sizeBytes: d.sizeBytes,
  createdAt: d.createdAt,
});

export async function listDocuments(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) throw notFound('Project');
  const docs = await prisma.projectDocument.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' } });
  return docs.map(toDto);
}

/** Saves an uploaded SOW into <workspace>/documents and records metadata. No analysis is performed (future phase). */
export async function saveDocument(projectId: string, file: Express.Multer.File) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw notFound('Project');
  if (!project.workspacePath) throw new Error('Project has no workspace');

  const user = await getCurrentUser();
  const dir = path.join(project.workspacePath, 'documents');
  await fs.mkdir(dir, { recursive: true });
  const storedName = `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`;
  const storagePath = path.join(dir, storedName);
  await fs.writeFile(storagePath, file.buffer);

  // multer decodes names as latin1; restore UTF-8 names
  const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
  try {
    const doc = await prisma.projectDocument.create({
      data: {
        projectId,
        originalName,
        storedName,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        storagePath,
        uploadedById: user.id,
      },
    });
    await logActivity({ projectId, action: 'document.uploaded', message: `Uploaded SOW document "${originalName}"`, actorName: user.name });
    return toDto(doc);
  } catch (err) {
    await fs.rm(storagePath, { force: true });
    throw err;
  }
}

export async function getDocumentFile(id: string) {
  const doc = await prisma.projectDocument.findUnique({ where: { id } });
  if (!doc) throw notFound('Document');
  try {
    await fs.access(doc.storagePath);
  } catch {
    throw notFound('Document file');
  }
  return doc;
}

export async function deleteDocument(id: string) {
  const doc = await prisma.projectDocument.findUnique({ where: { id } });
  if (!doc) throw notFound('Document');
  await prisma.projectDocument.delete({ where: { id } });
  await fs.rm(doc.storagePath, { force: true });
  await logActivity({ projectId: doc.projectId, action: 'document.deleted', message: `Deleted document "${doc.originalName}"` });
}
