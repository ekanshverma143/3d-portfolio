import { NextResponse, type NextRequest } from "next/server";
import { OWNER_COOKIE, verifySession } from "@/lib/analytics/server";
import { cancelBooking } from "@/lib/workshop/bookings";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifySession(req.cookies.get(OWNER_COOKIE)?.value)) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  let id = "";
  try {
    const form = await req.formData();
    id = String(form.get("id") ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }
  if (!id) return NextResponse.json({ error: "Missing booking." }, { status: 400 });

  const res = await cancelBooking(id);
  if (!res.ok) return NextResponse.json({ error: "Could not find that booking." }, { status: 404 });

  return NextResponse.redirect(new URL("/owner/workshop", req.url), { status: 303 });
}
