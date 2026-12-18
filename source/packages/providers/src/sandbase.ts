// SandBase MAGI-2 catalog-only provider.
// The public endpoint/schema are documented on the SandBase page, but an authenticated, valid
// request through the current account returns 403 {"detail":"model_unavailable"} before any
// request id/job is created. generate() must never submit a paid request until the account has
// model access and the private-reference upload path is verified.
import { ProviderError } from './errors.js';
import { cloneModelInfo, MAGI2_MODEL_INFO } from './catalog.js';
import type {
  GenerateVideoInput,
  GenerateVideoOutput,
  VideoModelInfo,
} from './types.js';

export class SandbaseVideoProvider {
  readonly id = 'sandbase' as const;

  models(): VideoModelInfo[] {
    return [{
      ...cloneModelInfo(MAGI2_MODEL_INFO),
      available: false,
      unavailableReason: 'Legacy SandBase adapter removed; use tein:magi-2',
    }];
  }

  isConfigured(): boolean {
    return false;
  }

  generate(_input: GenerateVideoInput): Promise<GenerateVideoOutput> {
    return Promise.reject(
      new ProviderError(
        `sandbase/${MAGI2_MODEL_INFO.model} is unavailable: ${MAGI2_MODEL_INFO.unavailableReason ?? 'catalog only'}`,
        'PROVIDER_ERROR',
        false,
      ),
    );
  }
}
