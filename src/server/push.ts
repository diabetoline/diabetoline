/**
 * Trimiterea push-urilor (7 dec 2026). Două feluri de tokenuri:
 *  - `ExponentPushToken[...]` (iPhone): prin serviciul Expo, ca până acum (cheia APNs e pe EAS);
 *  - `fcm:<token>` (Android, din 1.1.3): direct prin Firebase Cloud Messaging v1, cu contul de serviciu din
 *    variabila secretă EAS `FCM_SERVICE_ACCOUNT` (JSON-ul din Firebase → Service accounts). Până la 1.1.3 pe Android
 *    `getExpoPushTokenAsync` eșua (proiectul n-avea Firebase), deci niciun telefon Android nu primea push.
 * Interfața rămâne cea a Expo: `sendPush(msgs)` întoarce `{ data: [{ status: "ok" | "error", message? }] }` în ordinea mesajelor.
 */
export type PushMsg = { to: string; title?: string; body?: string; sound?: string; channelId?: string; data?: Record<string, unknown> };
export type PushResult = { status: "ok" | "error"; message?: string };

type ServiceAccount = { project_id: string; client_email: string; private_key: string; token_uri?: string };
let cached: { token: string; exp: number } | null = null;

function b64url(input: ArrayBuffer | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function pemToDer(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(b64); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
function serviceAccount(): ServiceAccount | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT; if (!raw) return null;
  try { return JSON.parse(raw) as ServiceAccount; } catch { return null; }
}

/** Token OAuth2 pentru FCM, semnat cu cheia contului de serviciu (RS256), ținut în cache ~50 de minute. */
async function accessToken(sa: ServiceAccount): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const iat = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: sa.token_uri ?? "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }));
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
  const jwt = `${header}.${claims}.${b64url(sig)}`;
  const r = await fetch(sa.token_uri ?? "https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${jwt}` });
  if (!r.ok) throw new Error(`oauth ${r.status}`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}

async function sendFcm(sa: ServiceAccount, m: PushMsg): Promise<PushResult> {
  try {
    const token = await accessToken(sa);
    const data: Record<string, string> = {};
    for (const [k, v] of Object.entries(m.data ?? {})) if (v != null) data[k] = typeof v === "string" ? v : JSON.stringify(v);
    const body = { message: { token: m.to.slice(4), notification: { title: m.title ?? "", body: m.body ?? "" }, android: { priority: "high", notification: { channel_id: m.channelId ?? "reminders", sound: m.sound ?? "default" } }, data } };
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return { status: "ok" };
    const t = await r.text().catch(() => "");
    return { status: "error", message: `fcm ${r.status} ${t.slice(0, 120)}` };
  } catch (e) { return { status: "error", message: String((e as Error)?.message ?? e) }; }
}

/** Trimite toate mesajele; fiecare pe canalul potrivit tokenului. Nu aruncă. */
export async function sendPush(msgs: PushMsg[]): Promise<{ ok: boolean; data: PushResult[] }> {
  const out: PushResult[] = new Array(msgs.length);
  const expoIdx: number[] = [];
  const sa = serviceAccount();
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.to.startsWith("fcm:")) out[i] = sa ? await sendFcm(sa, m) : { status: "error", message: "FCM_SERVICE_ACCOUNT lipsă" };
    else expoIdx.push(i);
  }
  if (expoIdx.length) {
    try {
      const r = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(expoIdx.map((i) => msgs[i])) });
      const j = (await r.json().catch(() => ({}))) as { data?: PushResult[] };
      expoIdx.forEach((i, k) => { out[i] = j.data?.[k] ?? { status: r.ok ? "ok" : "error", message: r.ok ? undefined : `expo ${r.status}` }; });
    } catch (e) { for (const i of expoIdx) out[i] = { status: "error", message: String((e as Error)?.message ?? e) }; }
  }
  return { ok: out.every((x) => x?.status === "ok"), data: out };
}
