import { NextResponse, type NextRequest } from "next/server";
import { workshop } from "@/content/workshop";
import { addBooking, bookingId, releaseSlot, reserveSlot } from "@/lib/workshop/bookings";
import { availableSlots, slotStillOpen } from "@/lib/workshop/slots";
import { loadSettings, calendarConfigured, paymentConfigured } from "@/lib/workshop/settings";

export const dynamic = "force-dynamic";

type Body = {
  start?: number;
  name?: string;
  email?: string;
  whatsapp?: string;
  focus?: string;
};

const clean = (value: unknown, max: number) => String(value ?? "").trim().replace(/\s+/g, " ").slice(0, max);

export async function POST(req: NextRequest) {
  const settings = await loadSettings();
  if (!calendarConfigured(settings)) {
    return NextResponse.json({ error: "Times are not open yet." }, { status: 503 });
  }
  if (!paymentConfigured(settings)) {
    return NextResponse.json({ error: "Payments are not open yet." }, { status: 503 });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }

  const start = Number(body.start);
  const name = clean(body.name, 80);
  const email = clean(body.email, 120);
  const whatsapp = clean(body.whatsapp, 24);
  const focus = clean(body.focus, 400);

  if (!Number.isFinite(start)) return NextResponse.json({ error: "Pick a time first." }, { status: 400 });
  if (name.length < 2) return NextResponse.json({ error: "Add your name." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ error: "That email does not look right." }, { status: 400 });
  if (whatsapp && (whatsapp.replace(/\D/g, "").length < 10 || whatsapp.replace(/\D/g, "").length > 15)) {
    return NextResponse.json({ error: "That WhatsApp number does not look right." }, { status: 400 });
  }

  const { slots } = await availableSlots(settings);
  if (!slotStillOpen(slots, start)) {
    return NextResponse.json({ error: "That slot has just gone. Pick another one." }, { status: 409 });
  }

  const id = bookingId();
  const held = await reserveSlot(start, id);
  if (!held) return NextResponse.json({ error: "Someone else is booking that slot. Pick another one." }, { status: 409 });

  const amount = workshop.price * 100;
  let order: { id?: string } = {};
  try {
    const auth = Buffer.from(`${settings.razorpayKeyId}:${settings.razorpayKeySecret}`).toString("base64");
    const base = process.env.RAZORPAY_API_BASE ?? "https://api.razorpay.com";
    const res = await fetch(`${base}/v1/orders`, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount,
        currency: "INR",
        receipt: id,
        notes: { slot: new Date(start).toISOString(), product: "workshop-1-1" },
      }),
    });
    if (!res.ok) throw new Error(`razorpay ${res.status}`);
    order = (await res.json()) as { id?: string };
  } catch {
    await releaseSlot(start);
    return NextResponse.json({ error: "Could not start the payment. Try again in a minute." }, { status: 502 });
  }

  const saved = await addBooking({
    id,
    start,
    end: start + 2 * 60 * 60 * 1000,
    name,
    email,
    whatsapp,
    focus,
    amount: workshop.price,
    status: "pending",
    orderId: order.id,
    at: Date.now(),
  });
  if (!saved.ok) {
    await releaseSlot(start);
    return NextResponse.json({ error: "Could not save that. Email me instead." }, { status: 503 });
  }

  return NextResponse.json({
    bookingId: id,
    orderId: order.id,
    keyId: settings.razorpayKeyId,
    amount,
    currency: "INR",
    name,
    email,
  });
}
