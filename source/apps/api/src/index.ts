// Entry point: `pnpm --filter @ugc/api dev` (tsx) / `node dist/index.js`.
// Keep `PACKAGE_NAME` exported (scaffold test + tooling); bootstrap only runs when this file
// is the process entry, so importing it from tests/tooling never opens connections.
import { pathToFileURL } from 'node:url';
import { bootstrap } from './bootstrap.js';

export const PACKAGE_NAME = '@ugc/api';

function isProcessEntry(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && import.meta.url === pathToFileURL(entry).href;
}

if (isProcessEntry()) {
  // loadApiConfigOrExit already handled ConfigError with exit(1); anything else is a crash.
  void bootstrap().catch((err: unknown) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exit(1);
  });
}
