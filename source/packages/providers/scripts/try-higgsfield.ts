// Manual try-script for the Higgsfield Wan 3 adapter (T-032). Run AFTER the env keys exist:
//   pnpm --filter @ugc/providers exec tsx scripts/try-higgsfield.ts
// Optional flags: --prompt "..."  --duration 8  --aspect 9:16  --images a.jpg,b.png  --out dir
// Costs a real generation (uploads the images to Higgsfield first). Never reads env/*.env:
// export HIGGSFIELD_API_KEY=<KEY_ID> and HIGGSFIELD_SECRET=<KEY_SECRET> in the shell first
// (or a single HIGGSFIELD_API_KEY=KEY_ID:KEY_SECRET).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { getVideoProvider, probeVideo } from '../src/index.js';
import { HIGGSFIELD_MODEL } from '../src/higgsfield.js';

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
    duration: 8,
    aspect: '9:16',
    images: [],
    out: './temp',
    model: HIGGSFIELD_MODEL,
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
  const provider = getVideoProvider('higgsfield');
  if (!provider.isConfigured()) {
    console.error(
      'Higgsfield is not configured. Export HIGGSFIELD_API_KEY (KEY_ID) and HIGGSFIELD_SECRET (KEY_SECRET), or a single HIGGSFIELD_API_KEY=KEY_ID:KEY_SECRET.',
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
    console.error(
      'No reference images: pass --images a.jpg,b.png (Wan 3 reference-to-video needs 1-6).',
    );
    process.exit(1);
  }

  // Name the references in upload order at the top of the prompt; Wan reads no per-image captions.
  const prompt =
    args.prompt ??
    'Reference images, in this order:\nImage 1: the store counter photo.\n\nA short vertical UGC ad: the shop owner from the reference image presents the product at the counter, warm daylight, handheld feel.';
  console.log(
    `provider=higgsfield model=${args.model} duration=${args.duration}s aspect=${args.aspect} images=${images.length}`,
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
  const file = resolve(args.out, `higgsfield-${Date.now()}.mp4`);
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
