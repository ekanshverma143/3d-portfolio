import { NextResponse, type NextRequest } from "next/server";
import { OWNER_COOKIE, TZ, verifySession } from "@/lib/analytics/server";
import { loadSignups } from "@/lib/workshop/store";

export const dynamic = "force-dynamic";

const cell = (value: string) => `"${String(value).replace(/"/g, '""')}"`;

export async function GET(req: NextRequest) {
  if (!verifySession(req.cookies.get(OWNER_COOKIE)?.value)) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const { signups } = await loadSignups();
  const rows = [...signups].reverse();
  const csv = [
    ["name", "email", "whatsapp", "building", "registered_at", "waitlist"].map(cell).join(","),
    ...rows.map((s) =>
      [
        s.name,
        s.email,
        s.whatsapp,
        s.stack,
        new Date(s.at).toLocaleString("en-IN", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }),
        s.waitlist ? "yes" : "no",
      ]
        .map(cell)
        .join(","),
    ),
  ].join("\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="workshop-registrations.csv"',
      "Cache-Control": "no-store",
    },
  });
}
