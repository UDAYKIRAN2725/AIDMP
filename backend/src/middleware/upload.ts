import path from 'node:path';
import multer from 'multer';
import { ALLOWED_DOCUMENT_EXTENSIONS } from '@aidmp/shared';
import { env } from '../config/env';
import { badRequest } from '../lib/errors';

const ALLOWED_MIME = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/octet-stream', // some clients send this for docx
]);

/** Files are buffered in memory and persisted into the project workspace by DocumentService. */
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!(ALLOWED_DOCUMENT_EXTENSIONS as readonly string[]).includes(ext) || !ALLOWED_MIME.has(file.mimetype)) {
      return cb(badRequest('Only PDF and DOCX documents are allowed'));
    }
    cb(null, true);
  },
});
