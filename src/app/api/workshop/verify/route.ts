import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { confirmSlot, loadBookings, updateBooking } from "@/lib/workshop/bookings";
import { loadSettings } from "@/lib/workshop/settings";

export const dynamic = "force-dynamic";

type Body = { bookingId?: string; orderId?: string; paymentId?: string; signature?: string };

export async function POST(req: NextRequest) {
  const settings = await loadSettings();
  if (!settings.razorpayKeySecret) return NextResponse.json({ error: "Payments are not open." }, { status: 503 });

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }

  const { bookingId, orderId, paymentId, signature } = body;
  if (!bookingId || !orderId || !paymentId || !signature) {
    return NextResponse.json({ error: "Missing payment details." }, { status: 400 });
  }

  const expected = createHmac("sha256", settings.razorpayKeySecret).update(`${orderId}|${paymentId}`).digest("hex");
  const got = Buffer.from(signature);
  const want = Buffer.from(expected);
  if (got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: "That payment could not be verified." }, { status: 400 });
  }

  const { bookings } = await loadBookings();
  const booking = bookings.find((b) => b.id === bookingId);
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });

  await updateBooking(booking.id, { status: "paid", paymentId, orderId });
  await confirmSlot(booking.start, booking.id);

  return NextResponse.json({ ok: true, id: booking.id, start: booking.start, end: booking.end });
}
