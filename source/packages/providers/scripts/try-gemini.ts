// Manual try-script for the Gemini Omni adapter (T-031). Run AFTER the env key exists:
//   pnpm --filter @ugc/providers exec tsx scripts/try-gemini.ts
// Optional flags: --prompt "..."  --duration 5  --aspect 9:16  --images a.jpg,b.png  --out dir
// Costs a real generation (default 5s, 720p). Never reads env/*.env; export the vars yourself:
//   GEMINI_API_KEY=...            (Gemini API mode), or
//   GOOGLE_APPLICATION_CREDENTIALS=... VERTEX_PROJECT=... VERTEX_LOCATION=...   (Vertex mode)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { getVideoProvider, probeVideo } from '../src/index.js';
import { GEMINI_MODEL } from '../src/gemini.js';

interface Args {
  prompt?: string;
  duration: number;
  aspect: string;
  images: string[];
  out: string;
  model: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    duration: 5,
    aspect: '9:16',
    images: [],
    out: './temp',
    model: GEMINI_MODEL,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--prompt') args.prompt = argv[++i];
    else if (arg === '--duration') args.duration = Number(argv[++i]);
    else if (arg === '--aspect') args.aspect = argv[++i];
    else if (arg === '--images') args.images = (argv[++i] ?? '').split(',').filter(Boolean);
    else if (arg === '--out') args.out = argv[++i];
    else if (arg === '--model') args.model = argv[++i];
    else {
      console.error(`unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv);
  const provider = getVideoProvider('gemini');
  if (!provider.isConfigured()) {
    console.error(
      'Gemini is not configured. Set GEMINI_API_KEY, or GOOGLE_APPLICATION_CREDENTIALS + VERTEX_PROJECT + VERTEX_LOCATION.',
    );
    console.error('These scripts never read env/*.env — export the variables in the shell first.');
    process.exit(1);
  }
  const images = await Promise.all(
    args.images.map(async (path) => ({
      id: basename(path),
      mime: 'application/octet-stream' as const, // real mime sniffed by image-prep (JPEG out)
      data: await readFile(resolve(path)),
    })),
  );
  if (images.length === 0) {
    console.error('No reference images: pass --images a.jpg,b.png (Gemini Omni needs 1-6).');
    process.exit(1);
  }

  const prompt =
    args.prompt ??
    'A short vertical UGC ad: a friendly shop owner presents the product from the reference images to the camera, warm daylight, handheld feel.';
  console.log(
    `provider=gemini model=${args.model} duration=${args.duration}s aspect=${args.aspect} images=${images.length}`,
  );
  const started = Date.now();
  const output = await provider.generate({
    model: args.model,
    prompt,
    referenceImages: images,
    durationSec: args.duration,
    aspectRatio: args.aspect as '9:16' | '16:9',
    signal: AbortSignal.timeout(15 * 60 * 1000),
  });
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  await mkdir(args.out, { recursive: true });
  const file = resolve(args.out, `gemini-${Date.now()}.mp4`);
  await writeFile(file, output.data);
  const probed = await probeVideo(output.data);
  console.log(`done in ${seconds}s -> ${file}`);
  console.log(
    `jobId=${output.providerJobId ?? '-'} ffprobe=${probed ? `${probed.width}x${probed.height} ${probed.durationSec ?? '?'}s` : 'unavailable'}`,
  );
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
  process.exit(1);
});
