// One tiny DB interface, two backends: Neon (production) and PGlite (local dev/tests: DATABASE_URL=pglite:memory).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  tx<T>(fn: (q: Db) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
}
export class DbConfigError extends Error {}

let dbPromise: Promise<Db> | null = null;
export function getDb(): Promise<Db> {
  if (!dbPromise) dbPromise = makeDb(process.env.DATABASE_URL ?? '');
  return dbPromise;
}
export function setDb(db: Db | null) { dbPromise = db ? Promise.resolve(db) : null; }

export async function makeDb(url: string): Promise<Db> {
  if (!url) throw new DbConfigError('DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.');
  if (url.startsWith('pglite:')) {
    const db = await makePglite(url.slice('pglite:'.length));
    await migrate(db);
    return db;
  }
  return makeNeon(url);
}

async function makeNeon(url: string): Promise<Db> {
  const { Pool, neonConfig, types } = await import('@neondatabase/serverless');
  // Neon returns bigint (OID 20: bigserial ids, count(*)) as TEXT, PGlite returns numbers. Normalise to numbers so ids compare
  // the same everywhere (this mismatch silently discarded every Gemini judgment in production). Our values are far below 2^53.
  types.setTypeParser(20, (v: string) => Number(v));
  if (typeof WebSocket === 'undefined') throw new DbConfigError('Needs Node 22+ (global WebSocket).');
  neonConfig.webSocketConstructor = WebSocket;
  const pool = new Pool({ connectionString: url, max: 5 });
  type C = { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }> };
  const wrap = (c: C): Db => ({
    async query<T>(sql: string, params?: unknown[]) { return (await c.query(sql, params)).rows as T[]; },
    tx: () => { throw new Error('nested transactions are not supported'); },
    exec: async (sql: string) => { await c.query(sql); },
  });
  return {
    async exec(sql) { await pool.query(sql); },
    async query<T>(sql: string, params?: unknown[]) { return (await pool.query(sql, params)).rows as T[]; },
    async tx<T>(fn: (q: Db) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(wrap(client));
        await client.query('COMMIT');
        return out;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally { client.release(); }
    },
  };
}

async function makePglite(where: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = where === 'memory' || where === '' ? new PGlite() : new PGlite(where);
  await pg.waitReady;
  let chain: Promise<unknown> = Promise.resolve();
  return {
    async exec(sql) { await pg.exec(sql); },
    async query<T>(sql: string, params?: unknown[]) { return (await pg.query(sql, params as unknown[])).rows as T[]; },
    tx<T>(fn: (q: Db) => Promise<T>) {
      const run = chain.then(() => pg.transaction(async (t) => fn({
        async query<U>(sql: string, params?: unknown[]) { return (await t.query(sql, params as unknown[])).rows as U[]; },
        tx: () => { throw new Error('nested transactions are not supported'); },
        exec: async (sql: string) => { await t.exec(sql); },
      })));
      chain = run.catch(() => {});
      return run as Promise<T>;
    },
  };
}

/** Applies every db/migrations/*.sql once, in filename order. */
export async function migrate(db: Db) {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const dir = join(process.cwd(), 'db', 'migrations');
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const done = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name));
  for (const f of files) {
    if (done.has(f)) continue;
    await db.exec(readFileSync(join(dir, f), 'utf8'));
    await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
  }
}
