import { getRedis } from "@/lib/analytics/server";

export type Signup = {
  id: string;
  name: string;
  email: string;
  whatsapp: string;
  stack: string;
  at: number;
  waitlist: boolean;
};

const KEY = "workshop:signups";

export function normalizeSignup(
  input: unknown,
): { ok: true; value: Omit<Signup, "id" | "at" | "waitlist"> } | { ok: false; error: string } {
  const body = (input ?? {}) as Record<string, unknown>;
  const name = String(body.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const email = String(body.email ?? "").trim().slice(0, 120);
  const whatsapp = String(body.whatsapp ?? "").trim().slice(0, 24);
  const stack = String(body.stack ?? "").trim().replace(/\s+/g, " ").slice(0, 200);

  if (name.length < 2) return { ok: false, error: "Add your name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: "That email does not look right." };
  if (whatsapp) {
    const digits = whatsapp.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 15) return { ok: false, error: "That WhatsApp number does not look right." };
  }

  return { ok: true, value: { name, email, whatsapp, stack } };
}

export async function loadSignups(): Promise<{ configured: boolean; signups: Signup[] }> {
  const redis = getRedis();
  if (!redis) return { configured: false, signups: [] };
  try {
    const rows = await redis.lrange<string | Signup>(KEY, 0, 499);
    const signups = rows
      .map((row) => {
        if (typeof row === "string") {
          try {
            return JSON.parse(row) as Signup;
          } catch {
            return null;
          }
        }
        return row as Signup;
      })
      .filter((s): s is Signup => Boolean(s && s.name && s.email));
    return { configured: true, signups };
  } catch {
    return { configured: true, signups: [] };
  }
}

const newId = () => Math.random().toString(36).slice(2, 10);

export async function addSignup(
  value: Omit<Signup, "id" | "at" | "waitlist">,
  seats: number,
): Promise<{ ok: true; position: number; waitlist: boolean } | { ok: false; error: "storage" | "duplicate" }> {
  const redis = getRedis();
  if (!redis) return { ok: false, error: "storage" };
  try {
    const taken = await redis.llen(KEY);
    const entry: Signup = { id: newId(), ...value, at: Date.now(), waitlist: taken >= seats };
    await redis.lpush(KEY, JSON.stringify(entry));
    return { ok: true, position: taken + 1, waitlist: entry.waitlist };
  } catch {
    return { ok: false, error: "storage" };
  }
}

/** Removes one registration by id (older rows without an id are matched on their timestamp). */
export async function removeSignup(key: string): Promise<{ ok: boolean; removed: number }> {
  const redis = getRedis();
  if (!redis) return { ok: false, removed: 0 };
  try {
    const rows = await redis.lrange<string | Signup>(KEY, 0, 499);
    const keep: string[] = [];
    let removed = 0;
    for (const row of rows) {
      const raw = typeof row === "string" ? row : JSON.stringify(row);
      let parsed: Partial<Signup> | null = null;
      try {
        parsed = typeof row === "string" ? (JSON.parse(row) as Partial<Signup>) : (row as Partial<Signup>);
      } catch {
        parsed = null;
      }
      const rowKey = parsed?.id || String(parsed?.at ?? "");
      if (rowKey === key) {
        removed += 1;
        continue;
      }
      keep.push(raw);
    }
    if (!removed) return { ok: true, removed: 0 };
    const p = redis.pipeline();
    p.del(KEY);
    for (const raw of keep) p.rpush(KEY, raw);
    await p.exec();
    return { ok: true, removed };
  } catch {
    return { ok: false, removed: 0 };
  }
}
