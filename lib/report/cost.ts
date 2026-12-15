import type { Db } from '../db/pool';
import { ptDay } from '../gemini/budget';

// Equivalent paid-tier cost is a CONFIG assumption (USD per 1M tokens); the actual cost on the free tier is $0.
export const rates = () => ({ inPerM: Number(process.env.GEMINI_PAID_IN_PER_M ?? 0.3), outPerM: Number(process.env.GEMINI_PAID_OUT_PER_M ?? 2.5) });

export async function computeDailyCost(db: Db, day = ptDay()) {
  const [u] = await db.query<{ calls: string; i: string; o: string }>('SELECT count(*) calls, coalesce(sum(input_tokens),0) i, coalesce(sum(output_tokens),0) o FROM gemini_usage WHERE pt_day=$1', [day]);
  const r = rates(); const i = Number(u.i), o = Number(u.o);
  const eq = (i / 1e6) * r.inPerM + (o / 1e6) * r.outPerM;
  await db.query(`INSERT INTO daily_cost (day, gemini_calls, input_tokens, output_tokens, actual_usd, equivalent_usd, hosting_usd) VALUES ($1,$2,$3,$4,0,$5,0)
    ON CONFLICT (day) DO UPDATE SET gemini_calls=$2, input_tokens=$3, output_tokens=$4, equivalent_usd=$5`, [day, Number(u.calls), i, o, eq]);
}
