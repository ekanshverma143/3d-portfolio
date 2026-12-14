/**
 * A small iCalendar reader, enough for a Google Calendar export.
 *
 * It reads the secret iCal address of a calendar (read-only) and returns the
 * busy intervals inside a window. Recurring events are expanded for the common
 * rules: daily, weekly with BYDAY, monthly with BYMONTHDAY, with INTERVAL,
 * COUNT, UNTIL and EXDATE.
 */

export type Interval = { start: number; end: number };

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Fixed offsets for the zones a personal Indian calendar actually uses. */
const TZ_OFFSET_MIN: Record<string, number> = {
  "asia/kolkata": 330,
  "asia/calcutta": 330,
  utc: 0,
  gmt: 0,
  "etc/utc": 0,
};

const DEFAULT_OFFSET = 330; // Asia/Kolkata

const offsetFor = (tzid?: string) => (tzid ? (TZ_OFFSET_MIN[tzid.trim().toLowerCase()] ?? DEFAULT_OFFSET) : DEFAULT_OFFSET);

type Params = Record<string, string>;

function splitLine(line: string): { name: string; params: Params; value: string } | null {
  const colon = line.indexOf(":");
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const parts = head.split(";");
  const name = parts[0].toUpperCase();
  const params: Params = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name, params, value };
}

function parseDate(value: string, params: Params): { ms: number; allDay: boolean } | null {
  const raw = value.trim();
  if (params.VALUE === "DATE" || /^\d{8}$/.test(raw)) {
    const y = Number(raw.slice(0, 4));
    const m = Number(raw.slice(4, 6));
    const d = Number(raw.slice(6, 8));
    if (!y || !m || !d) return null;
    const offset = offsetFor(params.TZID);
    return { ms: Date.UTC(y, m - 1, d) - offset * MINUTE, allDay: true };
  }
  const match = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (!match) return null;
  const [, y, mo, d, h, mi, s, z] = match;
  const utc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  const offset = z ? 0 : offsetFor(params.TZID);
  return { ms: utc - offset * MINUTE, allDay: false };
}

const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function expandRule(
  rule: string,
  startMs: number,
  endMs: number,
  until: number,
): { start: number; end: number }[] {
  const map: Record<string, string> = {};
  for (const chunk of rule.split(";")) {
    const [k, v] = chunk.split("=");
    if (k && v) map[k.toUpperCase()] = v;
  }
  const freq = (map.FREQ ?? "").toUpperCase();
  const interval = Math.max(1, Number(map.INTERVAL ?? 1));
  const count = map.COUNT ? Number(map.COUNT) : Infinity;
  const byDay = map.BYDAY ? map.BYDAY.split(",").map((d) => d.replace(/[^A-Z]/g, "")) : null;
  const byMonthDay = map.BYMONTHDAY ? Number(map.BYMONTHDAY) : null;
  const duration = endMs - startMs;

  const offset = DEFAULT_OFFSET;
  const localStart = new Date(startMs + offset * MINUTE);
  const out: { start: number; end: number }[] = [];
  const horizon = Math.min(until, startMs + 400 * DAY);

  const push = (localMs: number) => {
    if (localMs > horizon) return false;
    if (localMs + duration < startMs) return true;
    out.push({ start: localMs - offset * MINUTE, end: localMs - offset * MINUTE + duration });
    return out.length < count;
  };

  if (freq === "WEEKLY") {
    const days = byDay && byDay.length ? byDay : [WEEKDAYS[localStart.getUTCDay()]];
    const base = Date.UTC(localStart.getUTCFullYear(), localStart.getUTCMonth(), localStart.getUTCDate());
    const weekStart = base - localStart.getUTCDay() * DAY;
    for (let w = 0; w < 60; w++) {
      let alive = true;
      for (const day of days) {
        const idx = WEEKDAYS.indexOf(day);
        if (idx < 0) continue;
        const candidate =
          weekStart + w * 7 * interval * DAY + idx * DAY + localStart.getUTCHours() * 60 * MINUTE + localStart.getUTCMinutes() * MINUTE;
        if (candidate < startMs) continue;
        if (!push(candidate)) alive = false;
      }
      if (!alive) break;
    }
  } else if (freq === "DAILY") {
    for (let i = 0; i < 400; i++) {
      const candidate = startMs + i * interval * DAY;
      if (!push(candidate)) break;
    }
  } else if (freq === "MONTHLY") {
    for (let i = 0; i < 36; i++) {
      const d = new Date(startMs + offset * MINUTE);
      const month = d.getUTCMonth() + i * interval;
      const day = byMonthDay ?? d.getUTCDate();
      const candidate =
        Date.UTC(d.getUTCFullYear(), month, day, d.getUTCHours(), d.getUTCMinutes()) - 0;
      if (!push(candidate)) break;
    }
  }

  return out;
}

export function busyFromIcs(ics: string, from: number, to: number): Interval[] {
  const text = ics.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
  const lines = text.split("\n");
  const busy: Interval[] = [];

  let inEvent = false;
  let fields: { name: string; params: Params; value: string }[] = [];

  const flush = () => {
    const get = (name: string) => fields.filter((f) => f.name === name);
    const startField = get("DTSTART")[0];
    if (!startField) return;
    const start = parseDate(startField.value, startField.params);
    if (!start) return;
    const endField = get("DTEND")[0];
    const end = endField ? parseDate(endField.value, endField.params) : null;
    const endMs = end ? end.ms : start.ms + (start.allDay ? DAY : 30 * MINUTE);
    if (get("TRANSP")[0]?.value?.toUpperCase() === "TRANSPARENT") return;
    if (get("STATUS")[0]?.value?.toUpperCase() === "CANCELLED") return;

    const rule = get("RRULE")[0]?.value;
    const exdates = new Set(
      get("EXDATE").flatMap((f) =>
        f.value
          .split(",")
          .map((v) => parseDate(v, f.params)?.ms)
          .filter((v): v is number => typeof v === "number"),
      ),
    );
    const untilField = get("UNTIL")[0]?.value;
    const ruleUntil = rule?.match(/UNTIL=([0-9TZ]+)/)?.[1];
    const ruleUntilMs = ruleUntil ? (parseDate(ruleUntil, {})?.ms ?? to) : (untilField ? (parseDate(untilField, {})?.ms ?? to) : to);

    const occurrences = rule ? expandRule(rule, start.ms, endMs, Math.min(ruleUntilMs, to)) : [{ start: start.ms, end: endMs }];
    for (const occ of occurrences) {
      if (exdates.has(occ.start)) continue;
      if (occ.end <= from || occ.start >= to) continue;
      busy.push({ start: Math.max(occ.start, from), end: Math.min(occ.end, to) });
    }
  };

  for (const line of lines) {
    if (line.startsWith("BEGIN:VEVENT")) {
      inEvent = true;
      fields = [];
      continue;
    }
    if (line.startsWith("END:VEVENT")) {
      if (inEvent) flush();
      inEvent = false;
      fields = [];
      continue;
    }
    if (!inEvent) continue;
    const parsed = splitLine(line);
    if (parsed) fields.push(parsed);
  }

  return busy.sort((a, b) => a.start - b.start);
}

export function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const item of sorted) {
    const last = out[out.length - 1];
    if (last && item.start <= last.end) last.end = Math.max(last.end, item.end);
    else out.push({ ...item });
  }
  return out;
}
