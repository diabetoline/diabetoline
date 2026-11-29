/**
 * Alerte în timp real pe telefonul lui Alex (19 nov 2026, Alex: „alerte în timp real pentru instalări noi… să le primesc pe telefon”).
 * Canal: ntfy (aplicația ntfy pe iPhone/Android, abonată la subiectul `NTFY_TOPIC`; fără cont, fără chei). Rezervă: email prin Resend.
 * Ce alertează: app_install (țară, platformă, sursă, a câta de azi), trial_start, purchase, family_linked, feedback_sent.
 * Protecție la volum: după `BURST` instalări într-o zi, instalările se anunță doar din 10 în 10 (restul evenimentelor rămân instant).
 */
import { createClient } from "@supabase/supabase-js";

const SB_URL = process.env.SUPABASE_URL ?? "https://boxyorzzmvjezaspestt.supabase.co";
const TOPIC = process.env.NTFY_TOPIC ?? "diabetoline-32adf13ea3a7";
const NTFY = process.env.NTFY_URL ?? "https://ntfy.sh";
const BURST = Number(process.env.ALERT_BURST ?? 30);

const FLAG: Record<string, string> = { RO: "🇷🇴", DE: "🇩🇪", AT: "🇦🇹", CH: "🇨🇭", GB: "🇬🇧", US: "🇺🇸", HU: "🇭🇺", FR: "🇫🇷", IT: "🇮🇹", ES: "🇪🇸", NL: "🇳🇱", BE: "🇧🇪", PL: "🇵🇱", CZ: "🇨🇿", MD: "🇲🇩", DK: "🇩🇰", SE: "🇸🇪", NO: "🇳🇴", FI: "🇫🇮", PT: "🇵🇹", IE: "🇮🇪" };
const flag = (c?: string | null) => (c ? `${FLAG[c] ?? "🌍"} ${c}` : "🌍 ?");
const plat = (p?: string | null) => (p === "ios" ? "iPhone" : p === "android" ? "Android" : p ?? "?");

type Row = { name: string; country: string | null; platform: string | null; source: string | null; props: Record<string, unknown> };

async function push(title: string, message: string, tags: string, priority = 3): Promise<void> {
  try {
    await fetch(`${NTFY}/${TOPIC}`, { method: "POST", headers: { Title: title, Tags: tags, Priority: String(priority), "Content-Type": "text/plain; charset=utf-8" }, body: message });
  } catch { /* alerta nu trebuie să strice evenimentul */ }
}

/** Numărul de instalări de azi (ora României), ca să știm a câta e și dacă am depășit pragul. */

/** Chemată după ce evenimentele au fost scrise; nu aruncă niciodată.
 * 29 nov 2026 (Alex: „la ntfy doar abonamente plătite noi, nimic altceva”): singura alertă e `purchase`. */
export async function alertOnEvents(rows: Row[]): Promise<void> {
  for (const r of rows) {
    if (r.name === "purchase") await push("💰 Abonament nou!", `${flag(r.country)} · ${plat(r.platform)} · ${String(r.props.plan ?? "")}`, "moneybag", 4);
  }
}

/** Notificare de test (ruta /api/ping). */
export async function testPush(): Promise<boolean> {
  try {
    const r = await fetch(`${NTFY}/${TOPIC}`, { method: "POST", headers: { Title: "Diabetoline · test", Tags: "white_check_mark", "Content-Type": "text/plain; charset=utf-8" }, body: "Alertele merg. De acum primești aici doar abonamentele plătite noi." });
    return r.ok;
  } catch { return false; }
}

/** Raportare în comunitate (22 nov 2026): Alex află imediat și vede coada la /api/moderate. */
export async function notifyModeration(commentId: number, excerpt: string): Promise<void> {
  // 29 nov 2026: fără push la raportări (Alex vrea pe ntfy doar plățile); raportările rămân în /api/moderate și în raportul zilnic pe email
  void commentId; void excerpt;
}
