/**
 * Tokenul de push al telefonului (7 dec 2026). Pe Android luăm tokenul FCM al dispozitivului (`fcm:<token>`), pe care
 * serverul îl trimite direct prin Firebase (`src/server/push.ts`); pe iPhone rămâne tokenul Expo (APNs prin Expo).
 * Pe build-urile Android fără Firebase (≤ 1.1.2) ambele apeluri eșuează → null, ca înainte.
 */
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Platform } from "react-native";

export async function getPushToken(): Promise<string | null> {
  try {
    if (Platform.OS === "android") {
      const d = await Notifications.getDevicePushTokenAsync();
      const t = typeof d.data === "string" ? d.data : String((d.data as { token?: string })?.token ?? "");
      if (t) return `fcm:${t}`;
    }
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    return data || null;
  } catch { return null; }
}
