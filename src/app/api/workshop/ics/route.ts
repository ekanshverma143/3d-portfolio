import { NextResponse, type NextRequest } from "next/server";
import { loadBookings } from "@/lib/workshop/bookings";
import { bookingIcs } from "@/lib/workshop/slots";

export const dynamic = "force-dynamic";

/** The booker's own copy of the session, so it can go straight into their calendar. */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const { bookings } = await loadBookings();
  const booking = bookings.find((b) => b.id === id && b.status === "paid");
  if (!booking) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const ics = bookingIcs({
    id: booking.id,
    start: booking.start,
    end: booking.end,
    title: "Workshop: build an AI agent that survives production",
    description: `Two hours, one to one, with Ekansh Verma.${booking.focus ? `\nFocus: ${booking.focus}` : ""}`,
  });

  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="workshop.ics"',
      "Cache-Control": "no-store",
    },
  });
}
