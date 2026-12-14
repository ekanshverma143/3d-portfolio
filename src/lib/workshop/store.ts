import { getRedis } from "@/lib/analytics/server";

export type Signup = {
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
): { ok: true; value: Omit<Signup, "at" | "waitlist"> } | { ok: false; error: string } {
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

export async function addSignup(
  value: Omit<Signup, "at" | "waitlist">,
  seats: number,
): Promise<{ ok: true; position: number; waitlist: boolean } | { ok: false; error: "storage" | "duplicate" }> {
  const redis = getRedis();
  if (!redis) return { ok: false, error: "storage" };
  try {
    const taken = await redis.llen(KEY);
    const entry: Signup = { ...value, at: Date.now(), waitlist: taken >= seats };
    await redis.lpush(KEY, JSON.stringify(entry));
    return { ok: true, position: taken + 1, waitlist: entry.waitlist };
  } catch {
    return { ok: false, error: "storage" };
  }
}
