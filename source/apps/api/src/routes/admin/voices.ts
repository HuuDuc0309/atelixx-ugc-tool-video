// Admin voice routes (T-923, T-928; contracts/05 + 14), under `/api/admin` behind `requireAdmin`:
//   GET  /voices                      ElevenLabs voices for the template editor (cached a few minutes), with the
//                                     Vietnamese models of each voice and the models that speak Vietnamese
//   GET  /voices/:voiceId             the model the editor should auto-fill for a voice (+ its saved settings)
//   POST /voices/preview              "Nghe thử đúng cấu hình": synthesizes a short text through the SAME path as a
//                                     real clip (model order, language_code, overridden settings) -> audio/mpeg
//   GET  /debug/runs/:runId/voice     mp3 of a debug run's voice clip (HTTP Range, like the video)
import { AppError, VOICE_ID_REGEX } from '@ugc/core';
import type { FastifyInstance } from 'fastify';
import type { Storage } from '@ugc/shared';
import type { VoiceService } from '../../services/voice.js';
import { sendStorageObject } from '../public/media.js';

export function registerVoiceAdminRoutes(
  app: FastifyInstance,
  voice: Pick<VoiceService, 'listVoices' | 'resolveVoice' | 'previewVoice' | 'getDebugVoice'>,
  deps: { storage: Pick<Storage, 'getObject' | 'getRange'> },
): void {
  app.get('/voices', async () => voice.listVoices());

  app.post('/voices/preview', async (req, reply) => {
    const preview = await voice.previewVoice(req.body);
    return reply
      .header('content-type', preview.mime)
      .header('content-length', preview.data.length)
      .header('cache-control', 'no-store')
      // The model that really spoke, so the editor can show it next to the player.
      .header('x-voice-model', preview.modelId)
      .send(preview.data);
  });

  app.get('/voices/:voiceId', async (req) => {
    const { voiceId } = req.params as { voiceId: string };
    if (!VOICE_ID_REGEX.test(voiceId)) throw new AppError('INVALID_PARAMS', 'voiceId không hợp lệ.');
    return voice.resolveVoice(voiceId);
  });

  app.get('/debug/runs/:runId/voice', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const clip = await voice.getDebugVoice(runId);
    return sendStorageObject(reply, deps.storage, clip, req.headers.range);
  });
}
