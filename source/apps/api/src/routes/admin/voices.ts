// Admin voice routes (T-923, contracts/05 + 14), under `/api/admin` behind `requireAdmin`:
//   GET /voices                       ElevenLabs voices for the template editor (cached a few minutes)
//   GET /debug/runs/:runId/voice      mp3 of a debug run's voice clip (HTTP Range, like the video)
import type { FastifyInstance } from 'fastify';
import type { Storage } from '@ugc/shared';
import type { VoiceService } from '../../services/voice.js';
import { sendStorageObject } from '../public/media.js';

export function registerVoiceAdminRoutes(
  app: FastifyInstance,
  voice: Pick<VoiceService, 'listVoices' | 'getDebugVoice'>,
  deps: { storage: Pick<Storage, 'getObject' | 'getRange'> },
): void {
  app.get('/voices', async () => voice.listVoices());

  app.get('/debug/runs/:runId/voice', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const clip = await voice.getDebugVoice(runId);
    return sendStorageObject(reply, deps.storage, clip, req.headers.range);
  });
}
