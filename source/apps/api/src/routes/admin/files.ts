// work_space file endpoints (contracts/05): tree, read (text or image), write (text or
// multipart image), delete (skills/rules/covers only), history, restore.
import {
  AppError,
  MAX_PREVIEW_BYTES,
  WorkspaceEntryPathQuerySchema,
  WorkspacePathQuerySchema,
} from '@ugc/core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { WorkspaceAdminService } from '../../services/workspace-admin.js';
import { sendWorkspaceFile } from '../public/media.js';

function pathQuery(req: FastifyRequest): string {
  return WorkspacePathQuerySchema.parse(req.query ?? {}).path;
}

/** T-905: a file or a folder (the service checks which one exists). */
function entryPathQuery(req: FastifyRequest): string {
  return WorkspaceEntryPathQuerySchema.parse(req.query ?? {}).path;
}

/**
 * Multipart `file` part of a cover / preview upload (contract 05 PUT with a binary file).
 * The app-wide multipart cap is the 10 MB image limit; this route lifts it to the preview-video
 * cap and the service re-checks the per-type limit (images stay ≤ MAX_IMAGE_BYTES).
 */
export async function readImageUpload(
  req: FastifyRequest,
  maxBytes: number = MAX_PREVIEW_BYTES,
): Promise<{ mime: string; data: Buffer }> {
  if (!req.isMultipart()) {
    throw new AppError('INVALID_PARAMS', 'Dữ liệu gửi lên chưa đúng định dạng.', {
      errors: ['expected JSON { content } or multipart/form-data with a "file" part'],
    });
  }
  for await (const part of req.parts({ limits: { fileSize: maxBytes } })) {
    if (part.type === 'file') {
      if (part.fieldname !== 'file') {
        await part.toBuffer(); // drain, an unread stream stalls the parser
        continue;
      }
      const data = await part.toBuffer();
      return { mime: part.mimetype, data };
    }
  }
  throw new AppError('INVALID_PARAMS', 'Thiếu tệp ảnh.', {
    errors: ['multipart body has no "file" part'],
  });
}

export function registerFileRoutes(app: FastifyInstance, admin: WorkspaceAdminService): void {
  app.get('/files/tree', async () => admin.fileTree());

  app.get('/files/history', async (req) => admin.fileHistory(pathQuery(req)));

  app.get('/files', async (req, reply) => {
    const file = await admin.readFile(pathQuery(req));
    if (file.kind === 'text') {
      return reply
        .header('content-type', 'application/json; charset=utf-8')
        .status(200)
        .send({ path: file.path, content: file.content, updatedAt: file.updatedAt });
    }
    return sendWorkspaceFile(
      reply,
      { path: file.file, mime: file.mime, size: file.size },
      req.headers.range,
    );
  });

  app.put('/files', async (req) => {
    const path = pathQuery(req);
    if (req.isMultipart()) {
      const upload = await readImageUpload(req);
      return admin.writeImageFile(path, upload);
    }
    return admin.writeTextFile(path, req.body);
  });

  app.delete('/files', async (req) => admin.deleteFile(entryPathQuery(req)));

  // T-905: folder operations for the file explorer (create, rename).
  app.post('/files/mkdir', async (req, reply) => {
    const result = await admin.createDir(req.body);
    return reply.status(201).send(result);
  });

  app.post('/files/rename', async (req) => admin.renamePath(req.body));

  app.post('/files/restore', async (req) => admin.restoreFile(req.body));
}
