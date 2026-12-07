import { useEffect, useState } from "react";
import { Alert, Linking, Platform, ScrollView, Text, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { trialDaysLeft } from "../src/money";
import { PAYMENTS_LIVE } from "../src/access";
import { fetchPlans, purchase, restore, type Plan } from "../src/billing";
import { useStore } from "../src/store";
import { EULA_URL, privacyUrl } from "../src/i18n";
import { track } from "../src/analytics";
import { useTheme } from "../src/theme";
import { Icon } from "../src/ui/Icon";
import { Button, Hint, useScale } from "../src/ui/Primitives";

/**
 * Ecranul de abonare: 5 zile cu tot, fără card (proba e ținută în aplicație), sau plata pe loc.
 * Plata prin magazin: RevenueCat (`src/billing.ts`); în build-urile fără modul apare doar proba.
 */
export default function Paywall() {
  const t = useTheme(); const k = useScale(); const router = useRouter();
  const { t: s, s: state, set } = useStore();
  const { from } = useLocalSearchParams<{ from?: string }>();
  // deschis dintr-o funcție blocată (după probă): titlu diferit și „Rămân pe gratuit” în loc de „Începe proba”
  const locked = !!from && state.trialStart != null && trialDaysLeft(state.trialStart) === 0 && !state.entitled;
  useEffect(() => { track("paywall_view", { from: from ?? "welcome", locked }); if (locked) set({ paywallAt: Date.now() }); }, []);
  const offer = from === "offer3" || from === "verdict";
  // titlul spune ce pierde omul concret (24 nov 2026, Alex: „pagina de plată foarte eficient după probă”)
  const lockedTitle = from === "plate" ? s.pay_lock_plate : from === "ideas" ? s.pay_lock_ideas : from === "ask" ? s.pay_lock_ask : from === "report" ? s.pay_lock_report : from === "family" ? s.pay_lock_family : from === "scan" ? s.pay_lock_scan : s.pay_locked_title;
  const perMonth = (price: string) => { const n = parseFloat(price.replace(/[^\d.,]/g, "").replace(/\.(?=\d{3})/g, "").replace(",", ".")); const cur = price.replace(/[\d.,\s]/g, "").trim(); return Number.isFinite(n) && n > 0 ? `${(n / 12).toFixed(2).replace(".", ",")} ${cur}` : null; };
  const start = () => {
    if (!state.trialStart) track("trial_start");
    set({ welcomed: true, trialStart: state.trialStart ?? Date.now() });
    router.replace("/");
    // copilul merge direct la „pune codul părintelui”
    if (state.profile?.forWhom === "child") setTimeout(() => router.push("/family"), 50);
  };
  const perks = [s.q_plan_scan, s.q_plan_plate, s.q_plan_family_me, s.q_plan_report];
  // ce a folosit omul în probă (17 nov 2026): cifrele lui, nu promisiuni
  const since = state.trialStart ?? 0;
  const used = { sc: state.history.filter((h) => h.t >= since).length, pl: state.meals.filter((m) => m.t >= since).length, gl: state.glucose.filter((g) => g.t >= since).length };
  // după probă: cifrele din cele 5 zile; la oferta din ziua 3: „până acum” (25 nov 2026, ținta de conversie a lui Alex)
  const usedN = used.sc + used.pl + used.gl;
  const usedText = locked && usedN >= 3 ? s.pay_used(used.sc, used.pl, used.gl) : offer && usedN >= 1 ? s.pay_used_sofar(used.sc, used.pl, used.gl) : null;
  // planurile cu prețul magazinului; cumpărarea deschide fereastra Apple/Google
  const [plans, setPlans] = useState<Plan[]>([]); const [busy, setBusy] = useState(false);
  useEffect(() => { if (PAYMENTS_LIVE) fetchPlans().then(setPlans); }, []);
  const year = plans.find((p) => p.id === "year"), month = plans.find((p) => p.id === "month");
  const done = () => { set({ entitled: true, welcomed: true }); router.replace("/"); };
  const buy = async (p: Plan) => {
    setBusy(true); const r = await purchase(p); setBusy(false);
    if (r.ok) { track("purchase", { plan: p.id, from: from ?? "welcome" }); done(); } else if (!r.cancelled) Alert.alert(s.pay_fail);
  };
  const doRestore = async () => {
    setBusy(true); const ok = await restore(); setBusy(false);
    if (ok) { track("restore"); done(); } else Alert.alert(s.pay_restore_none);
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      {/* derulabil (24 nov 2026, iPhone-ul lui Alex cu text mare: titlul intra sub bara de sus și iconița ieșea din ecran) */}
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24, gap: 18, justifyContent: "center" }} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: "center" }}>
          <View style={{ width: 96, height: 96, borderRadius: 30, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }}><Icon name="care" size={54} color={t.accent} strokeWidth={1.8} /></View>
        </View>
        <Text style={{ color: t.ink, fontSize: 28 * k, fontWeight: "800", textAlign: "center", letterSpacing: -0.4 }}>{locked ? lockedTitle : offer || from === "welcome_pay" || from === "trial_home" ? s.pay_direct_title : s.pay_title}</Text>
        <Text style={{ color: t.muted, fontSize: 18 * k, textAlign: "center" }}>{locked ? s.pay_locked_sub : offer || from === "welcome_pay" || from === "trial_home" ? s.pay_direct_sub : s.pay_sub}</Text>
        {usedText && (
          <View style={{ backgroundColor: t.accentSoft, borderRadius: 16, padding: 14 }}>
            <Text style={{ color: t.ink, fontSize: 17 * k, lineHeight: 24 * k, textAlign: "center", fontWeight: "700" }}>{usedText}</Text>
          </View>
        )}
        <View style={{ backgroundColor: t.surface, borderRadius: 20, padding: 18, gap: 10, borderWidth: 1, borderColor: t.line }}>
          {perks.map((p, j) => <Text key={j} style={{ color: t.ink, fontSize: 16 * k, lineHeight: 23 * k }}>✓ {p}</Text>)}
        </View>
        {year && (
          <View style={{ alignItems: "center", gap: 6 }}>
            {/* un singur preț mare (25 nov 2026, Alex: „e foarte confuz” cu 29,99 · 49,99 · 4,17 · 5,99 pe același ecran) */}
            {year.intro ? <View style={{ backgroundColor: t.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}><Text style={{ color: "#fff", fontSize: 14 * k, fontWeight: "800" }}>{s.pay_off30}</Text></View> : null}
            <Text style={{ color: year.intro ? t.accent : t.ink, fontSize: 30 * k, fontWeight: "800", textAlign: "center" }}>{year.intro ? s.pay_first_year(year.intro) : s.pay_year(year.price)}</Text>
            <Text style={{ color: t.muted, fontSize: 15 * k, textAlign: "center" }}>{year.intro ? s.pay_then(year.price) : `${perMonth(year.price) ? s.pay_per_month(perMonth(year.price)!) + " · " : ""}${s.pay_cancel_short}`}</Text>
            <Text style={{ color: t.muted, fontSize: 15 * k }}>{s.pay_family}</Text>
            {/* Apple 3.1.2(c), 7 dec 2026: titlul, durata și prețul fiecărui abonament, în aplicație */}
            <Text style={{ color: t.muted, fontSize: 13 * k, textAlign: "center" }}>{s.pay_sub_title_year} · {year.price}{month ? `\n${s.pay_sub_title_month} · ${month.price}` : ""}</Text>
          </View>
        )}
        {locked || offer || from === "welcome_pay" || from === "trial_home" ? (
          <>
            {year && <Button title={`${s.pay_buy_year} · ${year.intro ?? year.price}`} size="xl" disabled={busy} onPress={() => buy(year)} />}
            {month && <Button title={`${s.pay_buy_month} · ${month.price}`} kind="soft" disabled={busy} onPress={() => buy(month)} />}
            <Button title={locked ? s.pay_stay_free : s.pay_later} kind={year ? "ghost" : undefined} size={year ? undefined : "xl"} onPress={() => { track("stay_free", { from: from ?? "" }); router.canGoBack() ? router.back() : router.replace("/"); }} />
          </>
        ) : (
          <>
            <Button title={s.pay_trial} size="xl" onPress={start} />
            {year && <Button title={`${s.pay_buy_year} · ${year.intro ?? year.price}`} kind="ghost" disabled={busy} onPress={() => buy(year)} />}
          </>
        )}
        {/* 26 nov 2026: 3 oameni au deschis fereastra Google Play și au închis-o — probabil fără card; spunem de factura de telefon și de copil */}
        {PAYMENTS_LIVE && year && <Hint style={{ textAlign: "center" }}>{Platform.OS === "ios" ? s.pay_how_ios : s.pay_how_android}</Hint>}
        <Hint style={{ textAlign: "center" }}>{s.pay_free_note}</Hint>
        {/* linkuri funcționale la EULA și confidențialitate (Apple 3.1.2(c)) */}
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 18, flexWrap: "wrap" }}>
          <Text onPress={() => Linking.openURL(EULA_URL)} style={{ color: t.accent, fontSize: 14 * k, textDecorationLine: "underline", padding: 4 }}>{s.pay_terms}</Text>
          <Text onPress={() => Linking.openURL(privacyUrl[state.lang])} style={{ color: t.accent, fontSize: 14 * k, textDecorationLine: "underline", padding: 4 }}>{s.pay_privacy}</Text>
        </View>
        {PAYMENTS_LIVE && <Text onPress={busy ? undefined : doRestore} style={{ color: t.accent, fontSize: 15 * k, textAlign: "center", padding: 8, textDecorationLine: "underline" }}>{s.pay_restore}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}
