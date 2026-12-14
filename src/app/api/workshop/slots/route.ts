import { NextResponse } from "next/server";
import { availableSlots } from "@/lib/workshop/slots";
import { calendarConfigured, loadSettings, paymentConfigured } from "@/lib/workshop/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await loadSettings();
  const calendar = calendarConfigured(settings);
  const { slots, error } = calendar
    ? await availableSlots(settings)
    : { slots: [], error: "calendar-not-configured" as const };
  return NextResponse.json(
    {
      slots,
      calendar,
      payments: paymentConfigured(settings),
      error: error ?? null,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
