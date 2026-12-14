import fs from 'node:fs/promises';
import path from 'node:path';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { getDocumentFile } from './document.service';

const MAX_CHARS = 200_000;

async function pdfText(buffer: Buffer) {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return { text: result.text, pages: result.total };
  } finally {
    await parser.destroy();
  }
}

/** Extracts plain text from a stored SOW (PDF or DOCX) so agents can read it. No analysis is done here. */
export async function extractDocumentText(documentId: string) {
  const doc = await getDocumentFile(documentId);
  const buffer = await fs.readFile(doc.storagePath);
  const ext = path.extname(doc.originalName).toLowerCase();

  let text = '';
  let pages: number | null = null;
  try {
    if (ext === '.pdf') {
      ({ text, pages } = await pdfText(buffer));
    } else if (ext === '.docx') {
      text = (await mammoth.extractRawText({ buffer })).value;
    }
  } catch (err) {
    logger.warn({ err, documentId }, 'Document text extraction failed');
    throw new AppError(422, 'Could not read text from this document. It may be corrupted, encrypted or image-only.', 'UNREADABLE_DOCUMENT');
  }

  const normalized = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return {
    documentId: doc.id,
    projectId: doc.projectId,
    originalName: doc.originalName,
    pages,
    characters: normalized.length,
    truncated: normalized.length > MAX_CHARS,
    text: normalized.slice(0, MAX_CHARS),
  };
}
