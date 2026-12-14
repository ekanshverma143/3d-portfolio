import { NextResponse, type NextRequest } from "next/server";
import { OWNER_COOKIE, verifySession } from "@/lib/analytics/server";
import { loadSettings, saveSettings, type Settings } from "@/lib/workshop/settings";

export const dynamic = "force-dynamic";

const num = (value: FormDataEntryValue | null, fallback: number) => {
  const n = Number(String(value ?? "").trim());
  return Number.isFinite(n) ? n : fallback;
};

export async function POST(req: NextRequest) {
  const back = (query = "") => NextResponse.redirect(new URL(`/owner/workshop/settings${query}`, req.url), 303);
  if (!verifySession(req.cookies.get(OWNER_COOKIE)?.value)) return back("?e=auth");

  const form = await req.formData();
  const current = await loadSettings();

  const patch: Partial<Settings> = {
    icsUrl: String(form.get("icsUrl") ?? "").trim(),
    razorpayKeyId: String(form.get("razorpayKeyId") ?? "").trim(),
    weekdayFrom: Math.min(23, Math.max(0, num(form.get("weekdayFrom"), current.weekdayFrom))),
    weekdayTo: Math.min(24, Math.max(1, num(form.get("weekdayTo"), current.weekdayTo))),
    weekendFrom: Math.min(23, Math.max(0, num(form.get("weekendFrom"), current.weekendFrom))),
    weekendTo: Math.min(24, Math.max(1, num(form.get("weekendTo"), current.weekendTo))),
    daysAhead: Math.min(90, Math.max(3, num(form.get("daysAhead"), current.daysAhead))),
    minNoticeHours: Math.min(168, Math.max(1, num(form.get("minNoticeHours"), current.minNoticeHours))),
    feedKey: current.feedKey || Math.random().toString(36).slice(2, 18),
  };

  // An empty secret field means "keep what is stored", so saving the form does not wipe it.
  const secret = String(form.get("razorpayKeySecret") ?? "").trim();
  if (secret) patch.razorpayKeySecret = secret;

  const result = await saveSettings(patch);
  return back(result.ok ? "?saved=1" : "?e=storage");
}
