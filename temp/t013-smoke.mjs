import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { connectDb, closeDb, createRepositories } from '../source/packages/db/dist/index.js';
import { createRedis, emitEvent } from '../source/packages/shared/dist/index.js';

const mongo = new URL(process.env.MONGO_URL); mongo.hostname = 'localhost';
const redisUrl = new URL(process.env.REDIS_URL); redisUrl.hostname = 'localhost';
const db = await connectDb(mongo.href);
const repos = createRepositories(db);
const redis = createRedis(redisUrl.href, { fresh: true });
const project = await repos.projects.create({ title: 'T-013 SSE smoke', templateSlug: 'sse-smoke', templateVersion: null });
const channel = `project:${project._id}`;
const log = [];
const record = (line) => { log.push(line); console.log(line); };
const count = async () => Number((await redis.pubsub('NUMSUB', channel))[1]);
const waitFor = async (check) => {
  const deadline = Date.now() + 5000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('Smoke condition timed out');
    await new Promise((r) => setTimeout(r, 25));
  }
};
function stream(after) {
  const args = ['-sS', '-N', '--max-time', '2'];
  if (after !== undefined) args.push('-H', `Last-Event-ID: ${after}`);
  args.push(`http://localhost:4001/api/projects/${project._id}/events`);
  const child = spawn('curl', args);
  let text = '';
  child.stdout.on('data', (data) => { text += data.toString(); });
  const done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => resolve({ text, code }));
  });
  return { done };
}
try {
  record(`project=${project._id}; API=http://localhost:4001; channel=${channel}`);
  record(`NUMSUB before=${await count()}`);
  const first = stream();
  await waitFor(async () => await count() === 1);
  record(`NUMSUB connected=${await count()}`);
  await emitEvent({ repos, redis }, { projectId: project._id, runId: null, type: 'status', payload: { step: 'agent', state: 'running', message: 'Kiểm tra SSE trực tiếp.' } });
  const live = await first.done;
  record(`curl -N realtime (exit=${live.code}, expected timeout=28):\n${live.text}`);
  if (!live.text.includes('id: 1\nevent: status')) throw new Error('Missing realtime event');
  await waitFor(async () => await count() === 0);
  record(`NUMSUB after client close=${await count()}`);
  await emitEvent({ repos, redis }, { projectId: project._id, runId: null, type: 'assistant.message', payload: { text: 'Sự kiện khi ngắt kết nối.' } });
  await emitEvent({ repos, redis }, { projectId: project._id, runId: null, type: 'run.locked', payload: {} });
  const reconnect = stream(1);
  const replay = await reconnect.done;
  record(`curl -N -H 'Last-Event-ID: 1' (exit=${replay.code}):\n${replay.text}`);
  const seqs = [...replay.text.matchAll(/^id: (\d+)$/gm)].map((m) => Number(m[1]));
  if (JSON.stringify(seqs) !== '[2,3]') throw new Error(`Bad replay: ${seqs}`);
  await waitFor(async () => await count() === 0);
  record(`NUMSUB after reconnect close=${await count()}; PASS realtime/replay/no-leak`);
} finally {
  await writeFile(new URL('./t013-smoke.log', import.meta.url), log.join('\n'));
  await repos.collections.runEvents.deleteMany({ projectId: project._id });
  await repos.collections.counters.deleteOne({ _id: `events:${project._id}` });
  await repos.collections.projects.deleteOne({ _id: project._id });
  await redis.quit();
  await closeDb();
}
