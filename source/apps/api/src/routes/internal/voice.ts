// POST /internal/voice (contracts/06 + 14). Relative to the `/internal` prefix; the service token
// is checked by the plugin hook in ./index.ts. T-928: ASYNCHRONOUS like `/internal/media/jobs` — 202 with
// `{ audioId, accepted: true }`; the clip is generated on the `voice.generate` queue and no audio facts are
// returned to the agent.
import type { FastifyInstance } from 'fastify';
import type { VoiceService } from '../../services/voice.js';

export function registerVoiceRoutes(app: FastifyInstance, voice: Pick<VoiceService, 'generateVoice'>): void {
  app.post('/voice', async (req, reply) => {
    return reply.status(202).send(await voice.generateVoice(req.body));
  });
}
