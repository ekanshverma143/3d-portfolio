import { NextResponse } from "next/server";
import { availableSlots } from "@/lib/workshop/slots";
import { calendarConfigured, loadSettings, paymentConfigured } from "@/lib/workshop/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await loadSettings();
  const { slots, error } = await availableSlots(settings);
  return NextResponse.json(
    {
      slots,
      calendar: calendarConfigured(settings),
      payments: paymentConfigured(settings),
      error: error ?? null,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
