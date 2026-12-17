/**
 * T-021 real run: the REAL Claude Agent SDK query through 9router, the REAL MCP `app` server
 * (get_project_context / generate_video), with a MOCK InternalClient standing in for the
 * /internal/* API (T-014 not merged yet). Proves:
 *   - the agent writes a master prompt and calls generate_video exactly once
 *   - referenceImageIds come from the provided list
 *   - the tool's poll loop returns the mocked video
 * Run: pnpm --filter @ugc/agent-service exec tsx ../../temp/t021-realrun.ts
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MEDIA_JOB_TIMEOUT_MS,
  type CreateMediaJobReq,
  type GetMediaJobRes,
  type InternalEventReq,
  type ProjectContextDto,
} from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { createAppMcp } from '../source/apps/agent-service/src/mcp-tools.js';
import { buildSystemPrompt } from '../source/apps/agent-service/src/prompts.js';
import { runAgent, type AgentSdkMessage } from '../source/apps/agent-service/src/sdk.js';
import { buildUserPrompt } from '../source/apps/agent-service/src/user-prompt.js';
import type { InternalClient } from '../source/apps/agent-service/src/internal-client.js';
import type { JobContext } from '../source/apps/agent-service/src/worker.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const ENV_FILE = path.join(REPO, 'env', 'agent.env');
const WORK_SPACE = path.join(REPO, 'source', 'apps', 'agent-service', 'work_space');
const TMP = path.join(HERE, 't021-run');

async function loadEnvFile(file: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!existsSync(file)) return out;
  for (const line of (await readFile(file, 'utf8')).split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i > 0) out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return out;
}

const projectId = 'p-t021';
const runId = 'r-t021';

const referenceImages = [
  { id: 'img-product-front', slot: 'product', slotLabel: 'Ảnh sản phẩm', mime: 'image/jpeg' },
  { id: 'img-product-side', slot: 'product', slotLabel: 'Ảnh sản phẩm', mime: 'image/jpeg' },
  { id: 'img-staff', slot: 'character', slotLabel: 'Ảnh nhân viên', mime: 'image/jpeg' },
  { id: 'img-store', slot: 'store', slotLabel: 'Ảnh quầy / cửa hàng', mime: 'image/jpeg' },
];

const ctx: ProjectContextDto = {
  project: {
    id: projectId,
    status: 'running',
    inputValues: {
      storeName: 'Shop sữa Mẹ Bông',
      deal: 'Mua 2 lốc tặng 1 hộp',
    },
    note: 'Khách muốn không khí tươi vui, nhân viên thân thiện.',
    templateVersion: null,
  },
  run: { id: runId, status: 'running' },
  template: {
    slug: 'counter-promo',
    name: 'Video giới thiệu tại quầy',
    description: '',
    enabled: true,
    order: 1,
    inputSchema: {
      textFields: [
        { key: 'storeName', label: 'Tên cửa hàng', required: true, maxLength: 60, multiline: false },
        { key: 'deal', label: 'Ưu đãi muốn nói trong video', required: false, maxLength: 120, multiline: false },
      ],
      imageSlots: [
        { key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 3 },
        { key: 'character', label: 'Ảnh nhân viên', min: 1, max: 2 },
        { key: 'store', label: 'Ảnh quầy / cửa hàng', min: 0, max: 1 },
      ],
    },
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8, aspectRatio: '9:16' } },
    agent: { model: null },
    instructionsFile: 'instructions.md',
    skills: ['video-prompt-writing'],
    rules: ['abbott-content.md'],
  },
  instructions: await readFile(path.join(WORK_SPACE, 'templates', 'counter-promo', 'instructions.md'), 'utf8'),
  rules: [
    { name: 'abbott-content.md', content: await readFile(path.join(WORK_SPACE, 'rules', 'abbott-content.md'), 'utf8') },
  ],
  referenceImages,
  agentModel: 'chang-chanh',
  agentConfig: { defaultModel: 'chang-chanh', maxTurns: 20, extraSystemPrompt: '' },
};

/** Mock api: records the lifecycle, captures the master prompt, returns a fake video. */
function mockClient(): {
  client: InternalClient;
  events: InternalEventReq[];
  created: CreateMediaJobReq[];
} {
  const events: InternalEventReq[] = [];
  const created: CreateMediaJobReq[] = [];
  let polls = 0;
  const client: InternalClient = {
    getContext: async () => ctx,
    startRun: async () => {},
    finishRun: async () => {},
    emitEvent: async (e) => {
      events.push(e);
    },
    createMediaJob: async (req) => {
      created.push(req);
      return { jobId: 'gen-t021', estimatedCost: 800 };
    },
    getMediaJob: async (id): Promise<GetMediaJobRes> => {
      polls += 1;
      if (polls < 2) return { jobId: id, status: 'running', result: null, error: null };
      return {
        jobId: id,
        status: 'succeeded',
        result: { videoUrl: '/api/projects/p-t021/video', durationSec: 8 },
        error: null,
      };
    },
  };
  return { client, events, created };
}

async function main(): Promise<void> {
  const fileEnv = await loadEnvFile(ENV_FILE);
  const pick = (k: string): string => process.env[k] ?? fileEnv[k] ?? '';
  const routerBaseUrl = pick('ROUTER_BASE_URL').replace(/\/+$/, '').replace(/\/v1$/, '');
  const routerApiKey = pick('ROUTER_API_KEY');
  const model = pick('AGENT_MODEL') || 'chang-chanh';
  if (!routerBaseUrl) throw new Error('missing ROUTER_BASE_URL');

  await mkdir(TMP, { recursive: true });
  const claudeConfigDir = path.join(TMP, 'claude-config');
  await mkdir(claudeConfigDir, { recursive: true });

  const logger = createLogger({ service: 't021-realrun', level: 'info' });
  const jobCtx: JobContext = { projectId, runId, generation: { mediaJobId: null, status: null } };
  const { client, events, created } = mockClient();
  const mcp = createAppMcp({ client, jobCtx, logger });

  const trace: string[] = [];

  const result = await runAgent({
    ctx,
    config: {
      routerBaseUrl,
      routerApiKey,
      workSpaceDir: WORK_SPACE,
      claudeConfigDir,
      queryTimeoutMs: MEDIA_JOB_TIMEOUT_MS,
      maxAttempts: 3,
    },
    logger,
    prompt: buildUserPrompt(ctx),
    systemPrompt: buildSystemPrompt(ctx),
    mcp,
    queryImpl: (params) => {
      trace.push(`prompt chars: ${params.prompt.length}`);
      return query(params as never) as unknown as AsyncIterable<AgentSdkMessage>;
    },
  });

  const prompt = created[0]?.params.prompt ?? '';
  await writeFile(path.join(TMP, 'master-prompt.txt'), prompt, 'utf8');
  await writeFile(
    path.join(TMP, 'result.json'),
    JSON.stringify({ result, events, created, jobCtx, trace }, null, 2),
    'utf8',
  );

  console.log('\n===== T-021 REAL RUN =====');
  console.log(`assistant message : ${result.assistantMessage}`);
  console.log(`generate_video    : ${created.length} call(s)`);
  console.log(`referenceImageIds : ${JSON.stringify(created[0]?.params.referenceImageIds)}`);
  console.log(`durationSec/ratio : ${created[0]?.params.durationSec}/${created[0]?.params.aspectRatio}`);
  console.log(`jobCtx.generation : ${JSON.stringify(jobCtx.generation)}`);
  console.log(`prompt/done event : ${events.some((e) => e.type === 'status' && e.payload.step === 'prompt' && e.payload.state === 'done')}`);
  console.log(`master prompt len : ${prompt.length} chars`);
  console.log(`\n----- MASTER PROMPT -----\n${prompt}\n----- END -----`);
}

const { query } = await import('@anthropic-ai/claude-agent-sdk');

await main();
