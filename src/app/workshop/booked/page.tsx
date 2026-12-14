import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/ui";
import { site } from "@/content/site";
import { loadBookings } from "@/lib/workshop/bookings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Booked",
  description: "Your workshop session is booked.",
  robots: { index: false, follow: false },
};

const TZ = "Asia/Kolkata";
const day = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const time = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });

export default async function BookedPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const { bookings } = await loadBookings();
  const booking = bookings.find((b) => b.id === id && b.status === "paid");

  return (
    <div className="min-h-dvh bg-[#f7f4ec] text-[#16150f]">
      <Container className="pt-32 pb-28 sm:pt-40">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8a8578]">Workshop</p>
        {!booking ? (
          <>
            <h1 className="mt-6 max-w-3xl text-4xl font-medium tracking-[-0.04em] sm:text-5xl">That booking is not here</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#4a473f]">
              The link may be old. Email{" "}
              <a href={`mailto:${site.email}?subject=Workshop`} className="underline decoration-[#b8431f] underline-offset-3">
                {site.email}
              </a>{" "}
              and I will find it.
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-6 max-w-3xl text-4xl font-medium tracking-[-0.04em] text-balance sm:text-5xl">
              You&apos;re booked, {booking.name.split(" ")[0]}.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#4a473f]">
              {day(booking.start)}, {time(booking.start)} to {time(booking.end)} IST. Two hours, one to one.
            </p>

            <div className="mt-10 max-w-xl rounded-2xl border border-[#ddd6c6] bg-white p-6">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8a8578]">What happens next</p>
              <ul className="mt-4 space-y-4 text-sm leading-relaxed text-[#4a473f]">
                <li className="flex gap-3">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-[#b8431f]" />
                  <span>The session is on my calendar with you on it, so the time is held on both sides.</span>
                </li>
                <li className="flex gap-3">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-[#b8431f]" />
                  <span>I send the joining link to {booking.email} today, along with a short setup note.</span>
                </li>
                <li className="flex gap-3">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-[#b8431f]" />
                  <span>
                    {booking.focus
                      ? `I start from what you wrote: ${booking.focus}.`
                      : "Bring the agent you want to work on, or build the reference one with me."}
                  </span>
                </li>
              </ul>
              <a
                href={`/api/workshop/ics?id=${booking.id}`}
                className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#16150f] px-5 py-3 text-sm font-medium text-[#f7f4ec] transition-colors hover:bg-[#b8431f]"
              >
                Add it to my calendar
              </a>
            </div>

            <p className="mt-8 text-sm text-[#8a8578]">
              Need to move it?{" "}
              <a href={`mailto:${site.email}?subject=Workshop%20reschedule`} className="text-[#16150f] underline decoration-[#b8431f] underline-offset-3">
                {site.email}
              </a>
              . <Link href="/workshop" className="text-[#16150f] underline decoration-[#b8431f] underline-offset-3">Back to the page</Link>.
            </p>
          </>
        )}
      </Container>
    </div>
  );
}
