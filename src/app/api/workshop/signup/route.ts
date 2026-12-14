import { NextResponse, type NextRequest } from "next/server";
import { clientIp, getRedis, shortHash } from "@/lib/analytics/server";
import { workshop } from "@/content/workshop";
import { addSignup, normalizeSignup } from "@/lib/workshop/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const ip = shortHash(clientIp(req.headers));
  const redis = getRedis();

  if (redis) {
    try {
      const key = `workshop:rl:${ip}`;
      const hits = Number((await redis.get<number>(key)) ?? 0);
      if (hits >= 6) return NextResponse.json({ error: "Too many tries. Email me instead." }, { status: 429 });
      await redis.incr(key);
      await redis.expire(key, 10 * 60);
    } catch {
      // A rate limiter that fails must not block a real registration.
    }
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }

  const parsed = normalizeSignup(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const saved = await addSignup(parsed.value, workshop.seats);
  if (!saved.ok) {
    return NextResponse.json({ error: "Could not save that. Email me instead." }, { status: 503 });
  }

  return NextResponse.json({ ok: true, position: saved.position, waitlist: saved.waitlist, seats: workshop.seats });
}
