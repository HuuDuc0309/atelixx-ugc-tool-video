// @ugc/db — MongoDB access layer (contracts/02-data-model.md). Used by apps/api.
export const PACKAGE_NAME = '@ugc/db';

export * from './client.js';
export * from './collections.js';
export * from './indexes.js';
export * from './seed.js';
export * from './repositories/index.js';
export { isDuplicateKeyError, newId } from './util.js';
