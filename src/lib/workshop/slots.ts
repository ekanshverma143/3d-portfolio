import { getRedis } from "@/lib/analytics/server";
import { busyFromIcs, mergeIntervals, type Interval } from "./ics";
import { loadBookings } from "./bookings";
import type { Settings } from "./settings";

export type Slot = { start: number; end: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 86_400_000;
const BUFFER = 30 * MINUTE;
const BLOCK = 2 * HOUR;
const ICS_TTL_SECONDS = 300;

export const TZ_OFFSET = 330;

/** Local (IST) calendar fields for a moment. */
function localParts(ms: number) {
  const d = new Date(ms + TZ_OFFSET * MINUTE);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
    hour: d.getUTCHours(),
  };
}

const localMs = (year: number, month: number, day: number, hour = 0, minute = 0) =>
  Date.UTC(year, month, day, hour, minute) - TZ_OFFSET * MINUTE;

async function fetchBusy(settings: Settings, from: number, to: number): Promise<{ busy: Interval[]; error?: string }> {
  if (!settings.icsUrl) return { busy: [], error: "calendar-not-configured" };
  const redis = getRedis();
  const cacheKey = "workshop:ics:busy";
  if (redis) {
    try {
      const cached = await redis.get<{ at: number; busy: Interval[] }>(cacheKey);
      if (cached && Date.now() - cached.at < ICS_TTL_SECONDS * 1000) {
        return { busy: cached.busy.filter((b) => b.end > from && b.start < to) };
      }
    } catch {
      // fall through to a live fetch
    }
  }
  try {
    const res = await fetch(settings.icsUrl, { cache: "no-store", headers: { "user-agent": "ekanshverma.site booking" } });
    if (!res.ok) return { busy: [], error: `calendar-${res.status}` };
    const text = await res.text();
    const busy = mergeIntervals(busyFromIcs(text, from, to));
    if (redis) {
      try {
        await redis.set(cacheKey, { at: Date.now(), busy }, { ex: ICS_TTL_SECONDS });
      } catch {
        // caching is optional
      }
    }
    return { busy };
  } catch {
    return { busy: [], error: "calendar-unreachable" };
  }
}

const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

/**
 * Two hour blocks inside the configured window, minus anything already on the
 * calendar, minus anything already booked, with a gap on either side so no two
 * sessions ever sit back to back.
 */
export async function availableSlots(settings: Settings, now = Date.now()): Promise<{ slots: Slot[]; error?: string }> {
  const from = now;
  const to = now + settings.daysAhead * DAY;
  const { busy, error } = await fetchBusy(settings, from, to);

  const { bookings } = await loadBookings();
  const taken = bookings
    .filter((b) => b.status !== "cancelled")
    .map((b) => ({ start: b.start, end: b.end }));

  const blocked = [...busy, ...taken];
  const slots: Slot[] = [];
  const earliest = now + settings.minNoticeHours * HOUR;

  const today = localParts(now);
  for (let dayOffset = 0; dayOffset <= settings.daysAhead; dayOffset++) {
    const dayStart = localMs(today.year, today.month, today.day + dayOffset);
    const parts = localParts(dayStart);
    const weekend = parts.weekday === 0 || parts.weekday === 6;
    const fromHour = weekend ? settings.weekendFrom : settings.weekdayFrom;
    const toHour = weekend ? settings.weekendTo : settings.weekdayTo;

    for (let hour = fromHour; hour + BLOCK / HOUR <= toHour; hour += BLOCK / HOUR) {
      const start = localMs(parts.year, parts.month, parts.day, hour);
      const end = start + BLOCK;
      if (start < earliest) continue;
      const padded = { start: start - BUFFER, end: end + BUFFER };
      if (blocked.some((b) => overlaps(padded, b))) continue;
      slots.push({ start, end });
    }
  }

  return { slots, error };
}

export function slotStillOpen(slots: Slot[], start: number) {
  return slots.some((s) => s.start === start);
}

/** A calendar file for one booking, so the booker can drop it into their own calendar. */
export function bookingIcs(opts: { id: string; start: number; end: number; title: string; description: string }): string {
  const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ekanshverma.site//workshop//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${opts.id}@ekanshverma.site`,
    `DTSTAMP:${fmt(Date.now())}`,
    `DTSTART:${fmt(opts.start)}`,
    `DTEND:${fmt(opts.end)}`,
    `SUMMARY:${opts.title}`,
    `DESCRIPTION:${opts.description.replace(/\n/g, "\\n")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
