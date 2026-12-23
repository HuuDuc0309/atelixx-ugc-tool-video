// Voice resolution (T-928, contracts/14): turns the template's `voice` block into the EXACT request the
// provider must get, so the generated voice sounds like the one the admin picked.
//
//   model      template.voice.modelId  →  a model the voice is verified with for Vietnamese
//              (eleven_v4, then eleven_v4_turbo, then any public one)  →  ELEVENLABS_DEFAULT_MODEL (eleven_v4)
//   language   `language_code` (ELEVENLABS_LANGUAGE_CODE, default `vi`) only when the model supports it
//   settings   only the fields the template overrides are sent; none = ElevenLabs uses the voice's saved ones
//   cost       characters × the model's `character_cost_multiplier` × USD/1K chars
//
// Lookups (`GET /v1/voices/{id}`, `GET /v1/models`) are cached for a few minutes and NEVER fail a clip: a
// lookup error falls back to the default model / the static model table (and is logged).
import {
  STATIC_VOICE_MODELS,
  VOICE_DETAIL_CACHE_MS,
  VOICE_LANGUAGE,
  VOICE_MODELS_CACHE_MS,
  pickVoiceModel,
  staticVoiceCostMultiplier,
  type VoiceConfig,
  type VoiceDetail,
  type VoiceModelInfo,
  type VoiceModelSource,
  type VoiceProvider,
} from '@ugc/core';

type ResolverLogger = { warn(fields: Record<string, unknown>, message: string): void };

export type VoiceResolverDeps = {
  provider: Pick<VoiceProvider<Buffer>, 'isConfigured' | 'getVoiceDetail' | 'listModels'>;
  /** `ELEVENLABS_DEFAULT_MODEL`. */
  defaultModelId: string;
  /** `ELEVENLABS_LANGUAGE_CODE`; `off`/`none`/empty = never send `language_code`. Default `vi`. */
  languageCode?: string | null | undefined;
  logger: ResolverLogger;
  detailCacheMs?: number;
  modelsCacheMs?: number;
  now?: () => number;
};

/** The names of the settings the template overrides (what will be sent as `voice_settings`). */
export type OverriddenSetting = 'stability' | 'similarityBoost' | 'style' | 'speed';

export type ResolvedVoice = {
  /** The template voice with `modelId` filled in (what the adapter synthesizes with). */
  voice: VoiceConfig;
  modelId: string;
  modelSource: VoiceModelSource;
  /** Models the voice is verified with for Vietnamese (empty = unknown / lookup failed). */
  verifiedModels: string[];
  /** `language_code` to send; undefined = not sent. */
  languageCode: string | undefined;
  /** `character_cost_multiplier` of the model (1 when unknown). */
  costMultiplier: number;
  /** Fields sent as `voice_settings`; empty = none sent, the voice's saved settings apply. */
  overriddenSettings: OverriddenSetting[];
  /** The voice detail could be read (false = fell back to the default model). */
  detailFound: boolean;
  modelsFromApi: boolean;
};

export type VoiceResolver = {
  resolve(voice: VoiceConfig): Promise<ResolvedVoice>;
  /** Cached voice detail; null when it cannot be read (not configured, unknown voice, outage). */
  detail(voiceId: string): Promise<VoiceDetail | null>;
  /** Cached TTS models; `fromApi: false` = the static Vietnamese table. */
  models(): Promise<{ models: VoiceModelInfo[]; fromApi: boolean }>;
  /** Models that speak `language` (default Vietnamese), best first. */
  supportedModels(language?: string): Promise<{ models: VoiceModelInfo[]; fromApi: boolean }>;
};

export function normalizeLanguageCode(value: string | null | undefined): string | undefined {
  const code = (value ?? VOICE_LANGUAGE).trim().toLowerCase();
  if (code === '' || code === 'off' || code === 'none' || code === 'false') return undefined;
  return code;
}

export function overriddenSettingsOf(voice: VoiceConfig): OverriddenSetting[] {
  const out: OverriddenSetting[] = [];
  if (voice.stability !== undefined) out.push('stability');
  if (voice.similarityBoost !== undefined) out.push('similarityBoost');
  if (voice.style !== undefined) out.push('style');
  if (voice.speed !== undefined) out.push('speed');
  return out;
}

export function createVoiceResolver(deps: VoiceResolverDeps): VoiceResolver {
  const now = deps.now ?? Date.now;
  const detailCacheMs = deps.detailCacheMs ?? VOICE_DETAIL_CACHE_MS;
  const modelsCacheMs = deps.modelsCacheMs ?? VOICE_MODELS_CACHE_MS;
  const languageCode = normalizeLanguageCode(deps.languageCode);
  const details = new Map<string, { at: number; value: VoiceDetail }>();
  const detailPending = new Map<string, Promise<VoiceDetail | null>>();
  let modelsCache: { at: number; models: VoiceModelInfo[] } | null = null;
  let modelsPending: Promise<VoiceModelInfo[] | null> | null = null;

  async function detail(voiceId: string): Promise<VoiceDetail | null> {
    const cached = details.get(voiceId);
    if (cached && now() - cached.at < detailCacheMs) return cached.value;
    if (!deps.provider.getVoiceDetail || !deps.provider.isConfigured()) return null;
    let pending = detailPending.get(voiceId);
    if (!pending) {
      pending = deps.provider
        .getVoiceDetail(voiceId)
        .then((value) => {
          details.set(voiceId, { at: now(), value });
          return value;
        })
        .catch((err: unknown) => {
          // Never fatal: the clip falls back to the default model. Not cached, so the next call retries.
          deps.logger.warn({ voiceId, err }, 'voice detail lookup failed; using the default model');
          return null;
        })
        .finally(() => {
          detailPending.delete(voiceId);
        });
      detailPending.set(voiceId, pending);
    }
    return pending;
  }

  async function apiModels(): Promise<VoiceModelInfo[] | null> {
    if (modelsCache && now() - modelsCache.at < modelsCacheMs) return modelsCache.models;
    if (!deps.provider.listModels || !deps.provider.isConfigured()) return null;
    modelsPending ??= deps.provider
      .listModels()
      .then((models) => {
        if (models.length === 0) return null;
        modelsCache = { at: now(), models };
        return models;
      })
      .catch((err: unknown) => {
        deps.logger.warn({ err }, 'model list lookup failed; using the static model table');
        return null;
      })
      .finally(() => {
        modelsPending = null;
      });
    return modelsPending;
  }

  async function models(): Promise<{ models: VoiceModelInfo[]; fromApi: boolean }> {
    const fromApi = await apiModels();
    return fromApi ? { models: fromApi, fromApi: true } : { models: [...STATIC_VOICE_MODELS], fromApi: false };
  }

  async function supportedModels(language = VOICE_LANGUAGE): Promise<{ models: VoiceModelInfo[]; fromApi: boolean }> {
    const all = await models();
    // The static table only lists Vietnamese-capable models, whatever `language` is asked.
    const list = all.fromApi ? all.models.filter((m) => m.languages.includes(language)) : all.models;
    return { models: list, fromApi: all.fromApi };
  }

  async function resolve(voice: VoiceConfig): Promise<ResolvedVoice> {
    const [voiceDetail, supported, all] = await Promise.all([detail(voice.voiceId), supportedModels(), models()]);
    const supportedIds = supported.models.map((m) => m.modelId);
    // Public models the voice is verified with for Vietnamese (`_eval`/`_exp`/`_hq`... variants are dropped).
    const verifiedModels: string[] = [];
    for (const entry of voiceDetail?.verifiedLanguages ?? []) {
      if (entry.language === VOICE_LANGUAGE && supportedIds.includes(entry.modelId) && !verifiedModels.includes(entry.modelId)) {
        verifiedModels.push(entry.modelId);
      }
    }
    const picked = pickVoiceModel({
      templateModelId: voice.modelId,
      verifiedModels,
      supportedModels: supportedIds,
      defaultModelId: deps.defaultModelId,
    });
    const info = all.models.find((m) => m.modelId === picked.modelId);
    // `language_code` only for a model known to speak it (a model that does not would reject the request).
    const sendLanguage = languageCode !== undefined && info !== undefined && (all.fromApi ? info.languages.includes(languageCode) : languageCode === VOICE_LANGUAGE);
    return {
      voice: { ...voice, modelId: picked.modelId },
      modelId: picked.modelId,
      modelSource: picked.source,
      verifiedModels,
      languageCode: sendLanguage ? languageCode : undefined,
      // A model missing from /v1/models (renamed/private) falls back to the static table, else x1 (the safe price).
      costMultiplier: info?.costMultiplier ?? staticVoiceCostMultiplier(picked.modelId),
      overriddenSettings: overriddenSettingsOf(voice),
      detailFound: voiceDetail !== null,
      modelsFromApi: all.fromApi,
    };
  }

  return { resolve, detail, models, supportedModels };
}
