// POST /internal/voice (contracts/06 + 14). Relative to the `/internal` prefix; the service token
// is checked by the plugin hook in ./index.ts. Synchronous: ElevenLabs answers in a few seconds.
import type { FastifyInstance } from 'fastify';
import type { VoiceService } from '../../services/voice.js';

export function registerVoiceRoutes(app: FastifyInstance, voice: Pick<VoiceService, 'generateVoice'>): void {
  app.post('/voice', async (req, reply) => {
    return reply.status(200).send(await voice.generateVoice(req.body));
  });
}
