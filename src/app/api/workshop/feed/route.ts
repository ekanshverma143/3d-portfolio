import { NextResponse, type NextRequest } from "next/server";
import { loadBookings } from "@/lib/workshop/bookings";
import { loadSettings } from "@/lib/workshop/settings";

export const dynamic = "force-dynamic";

const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/**
 * A read-only calendar of paid sessions, for him to subscribe to once from
 * Google Calendar ("From URL"). Anything booked here shows up on his phone.
 */
export async function GET(req: NextRequest) {
  const settings = await loadSettings();
  const key = req.nextUrl.searchParams.get("key") ?? "";
  if (!settings.feedKey || key !== settings.feedKey) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const { bookings } = await loadBookings();
  const events = bookings
    .filter((b) => b.status === "paid")
    .map((b) =>
      [
        "BEGIN:VEVENT",
        `UID:${b.id}@ekanshverma.site`,
        `DTSTAMP:${fmt(b.at)}`,
        `DTSTART:${fmt(b.start)}`,
        `DTEND:${fmt(b.end)}`,
        `SUMMARY:Workshop 1:1 with ${b.name.replace(/[,;\\]/g, " ")}`,
        `DESCRIPTION:${[b.email, b.whatsapp, b.focus].filter(Boolean).join(" · ").replace(/[,;\\]/g, " ")}`,
        "END:VEVENT",
      ].join("\r\n"),
    );

  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ekanshverma.site//workshop//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Workshop bookings", ...events, "END:VCALENDAR"].join("\r\n");

  return new NextResponse(ics, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" },
  });
}
