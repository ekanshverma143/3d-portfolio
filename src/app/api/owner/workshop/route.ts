import { NextResponse, type NextRequest } from "next/server";
import { OWNER_COOKIE, TZ, verifySession } from "@/lib/analytics/server";
import { loadBookings } from "@/lib/workshop/bookings";

export const dynamic = "force-dynamic";

const cell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

export async function GET(req: NextRequest) {
  if (!verifySession(req.cookies.get(OWNER_COOKIE)?.value)) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const { bookings } = await loadBookings();
  const rows = [...bookings].sort((a, b) => a.start - b.start);
  const csv = [
    ["slot", "name", "email", "whatsapp", "working_on", "amount", "status", "payment_id", "booked_at"].map(cell).join(","),
    ...rows.map((b) =>
      [
        new Date(b.start).toLocaleString("en-IN", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }),
        b.name,
        b.email,
        b.whatsapp,
        b.focus,
        b.amount,
        b.status,
        b.paymentId ?? "",
        new Date(b.at).toLocaleString("en-IN", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }),
      ]
        .map(cell)
        .join(","),
    ),
  ].join("\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="workshop-bookings.csv"',
      "Cache-Control": "no-store",
    },
  });
}
