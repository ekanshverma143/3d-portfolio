import { NextResponse, type NextRequest } from "next/server";
import { OWNER_COOKIE, verifySession } from "@/lib/analytics/server";
import { removeSignup } from "@/lib/workshop/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const back = (path: string) => NextResponse.redirect(new URL(path, req.url), 303);
  if (!verifySession(req.cookies.get(OWNER_COOKIE)?.value)) return back("/owner");

  const form = await req.formData();
  const key = String(form.get("key") ?? "").trim();
  if (key) await removeSignup(key);

  return back("/owner/workshop");
}
