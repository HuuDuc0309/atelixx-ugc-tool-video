// Process-wide MongoDB connection (contracts/02-data-model.md). One client per process.
import { MongoClient, type Db, type MongoClientOptions } from 'mongodb';

let client: MongoClient | null = null;
let db: Db | null = null;

export type ConnectDbOptions = {
  /** Database name; defaults to the one in the URL path (e.g. `/ugc`). */
  dbName?: string;
  clientOptions?: MongoClientOptions;
};

/** Connect once and cache the client. Calling again returns the cached Db. */
export async function connectDb(url: string, options: ConnectDbOptions = {}): Promise<Db> {
  if (db) return db;
  const c = new MongoClient(url, options.clientOptions);
  await c.connect();
  client = c;
  db = c.db(options.dbName);
  return db;
}

/** The connected Db. Throws if `connectDb` has not been called. */
export function getDb(): Db {
  if (!db) throw new Error('@ugc/db: not connected, call connectDb(url) first');
  return db;
}

/** The underlying MongoClient (e.g. for health checks). Throws if not connected. */
export function getClient(): MongoClient {
  if (!client) throw new Error('@ugc/db: not connected, call connectDb(url) first');
  return client;
}

export async function closeDb(): Promise<void> {
  const c = client;
  client = null;
  db = null;
  if (c) await c.close();
}
