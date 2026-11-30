/** GET /api/aftertrial?token=…&days=14 — ce fac oamenii după ziua 5 a probei (funcția SQL `app_after_trial`, migrarea 0016). */
import { createClient } from "@supabase/supabase-js";
import { authorized } from "./stats+api";

const SB_URL = process.env.SUPABASE_URL ?? "https://boxyorzzmvjezaspestt.supabase.co";

export async function GET(request: Request): Promise<Response> {
  if (!authorized(request)) return Response.json({ ok: false }, { status: 401 });
  const key = process.env.SUPABASE_SERVICE_KEY; if (!key) return Response.json({ ok: false, reason: "not_configured" }, { status: 503 });
  const days = Math.min(90, Math.max(7, Number(new URL(request.url).searchParams.get("days") ?? 14) || 14));
  const admin = createClient(SB_URL, key, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc("app_after_trial", { p_days: days });
  if (error) return Response.json({ ok: false, reason: error.message }, { status: 500 });
  return Response.json({ ok: true, days, ...(data as Record<string, unknown>) }, { headers: { "cache-control": "no-store" } });
}
