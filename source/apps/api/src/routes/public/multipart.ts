// Read the submit multipart body (contracts/04): `inputValues` (JSON string), `note`
// (optional) and repeated `images[<slotKey>]` files. Validation of the values themselves
// belongs to `validateSubmission` in the service; this module only turns HTTP parts into
// a plain `SubmissionInput` and rejects anything malformed with 400 INVALID_PARAMS.
import { AppError, MAX_IMAGE_BYTES, REF_IMAGES_HARD_CEILING, parseSubmitImageFieldName } from '@ugc/core';
import type { FastifyRequest } from 'fastify';
import type { SubmissionImageInput, SubmissionInput } from '../../services/projects.js';

// Only a safety bound: the template/model limit is enforced by `validateSubmission` in the service.
const MAX_TOTAL_IMAGES = REF_IMAGES_HARD_CEILING;

export async function readSubmission(req: FastifyRequest): Promise<SubmissionInput> {
  if (!req.isMultipart()) {
    throw new AppError('INVALID_PARAMS', 'Dữ liệu gửi lên chưa đúng định dạng.', {
      errors: ['expected multipart/form-data'],
    });
  }

  let inputValues: string | undefined;
  let note: string | undefined;
  const images: SubmissionImageInput[] = [];

  for await (const part of req.parts()) {
    if (part.type === 'file') {
      const slot = parseSubmitImageFieldName(part.fieldname);
      if (slot === null) {
        throw new AppError('INVALID_PARAMS', 'Ảnh không đúng mục yêu cầu.', {
          errors: [`unexpected file part "${part.fieldname}"`],
        });
      }
      // Drain every stream: an unread part stalls the parser.
      const data = await part.toBuffer();
      if (data.length > MAX_IMAGE_BYTES) {
        throw new AppError('INVALID_PARAMS', 'Mỗi ảnh tối đa 10 MB.', {
          errors: [`images[${slot}]: ${part.filename} is too large`],
        });
      }
      images.push({ slot, mime: part.mimetype, data });
      if (images.length > MAX_TOTAL_IMAGES) {
        throw new AppError('INVALID_PARAMS', 'Bạn gửi quá nhiều ảnh.', {
          errors: [`more than ${MAX_TOTAL_IMAGES} files`],
        });
      }
      continue;
    }

    if (part.fieldname === 'inputValues') {
      inputValues = String(part.value ?? '');
    } else if (part.fieldname === 'note') {
      note = String(part.value ?? '');
    } else if (part.fieldname === 'stub') {
      // T-911: the public route must never accept a debug field — reject outright.
      throw new AppError('INVALID_PARAMS', 'Dữ liệu gửi lên chưa đúng định dạng.', {
        errors: ['stub: not allowed on the public submit'],
      });
    }
    // Unknown text parts are ignored (forward compatibility).
  }

  return { inputValues, note, images };
}
