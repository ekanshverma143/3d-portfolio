import { getRedis } from "@/lib/analytics/server";
import { workshop } from "@/content/workshop";

export type Settings = {
  /** Google Calendar "secret address in iCal format". Read-only, used to work out what is already busy. */
  icsUrl: string;
  razorpayKeyId: string;
  razorpayKeySecret: string;
  /** Local hour (24h) a weekday session may start at, and the hour it must end by. */
  weekdayFrom: number;
  weekdayTo: number;
  weekendFrom: number;
  weekendTo: number;
  daysAhead: number;
  minNoticeHours: number;
  /** Secret key for the read-only calendar feed he can subscribe to from Google Calendar. */
  feedKey: string;
};

export const DEFAULT_SETTINGS: Settings = {
  icsUrl: process.env.GOOGLE_CALENDAR_ICS ?? "",
  razorpayKeyId: process.env.RAZORPAY_KEY_ID ?? "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET ?? "",
  weekdayFrom: workshop.window.weekday.from,
  weekdayTo: workshop.window.weekday.to,
  weekendFrom: workshop.window.weekend.from,
  weekendTo: workshop.window.weekend.to,
  daysAhead: workshop.window.daysAhead,
  minNoticeHours: workshop.window.minNoticeHours,
  feedKey: process.env.WORKSHOP_FEED_KEY ?? "",
};

const KEY = "workshop:settings";

export async function loadSettings(): Promise<Settings> {
  const redis = getRedis();
  if (!redis) return DEFAULT_SETTINGS;
  try {
    const stored = await redis.get<Partial<Settings>>(KEY);
    if (!stored || typeof stored !== "object") return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...stored };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(patch: Partial<Settings>): Promise<{ ok: boolean }> {
  const redis = getRedis();
  if (!redis) return { ok: false };
  try {
    const current = await loadSettings();
    const next: Settings = { ...current, ...patch };
    await redis.set(KEY, next);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export const calendarConfigured = (s: Settings) => Boolean(s.icsUrl);
export const paymentConfigured = (s: Settings) => Boolean(s.razorpayKeyId && s.razorpayKeySecret);
