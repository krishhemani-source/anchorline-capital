import { makeDb, migrate } from '../lib/db/pool';
async function main() {
  const url = process.env.DATABASE_URL ?? '';
  if (!url) { console.error('DATABASE_URL is missing. Put it in .env.local.'); process.exit(1); }
  const db = await makeDb(url);
  await migrate(db);
  const t = await db.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1");
  console.log(`Migration OK. Tables: ${t.map((x) => x.table_name).join(', ')}`);
  process.exit(0);
}
main().catch((e) => { console.error('Migration failed:', e.message); process.exit(1); });
