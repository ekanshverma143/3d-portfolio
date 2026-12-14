import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { OwnerTabs } from "@/components/owner/owner-tabs";
import { Container } from "@/components/ui";
import { site } from "@/content/site";
import { OWNER_COOKIE, verifySession } from "@/lib/analytics/server";
import { calendarConfigured, loadSettings, paymentConfigured } from "@/lib/workshop/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Workshop settings", robots: { index: false, follow: false } };

const input =
  "mt-2 h-11 w-full rounded-xl border border-line-strong bg-ink px-3.5 font-mono text-sm outline-none focus:border-signal";
const label = "text-sm text-fg";
const hint = "mt-2 text-xs leading-relaxed text-faint";

export default async function WorkshopSettings({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; e?: string }>;
}) {
  const authed = verifySession((await cookies()).get(OWNER_COOKIE)?.value);
  if (!authed) redirect("/owner");

  const sp = await searchParams;
  const s = await loadSettings();
  const feed = s.feedKey ? `${site.url}/api/workshop/feed?key=${s.feedKey}` : "";

  return (
    <Container className="pt-28 pb-24 sm:pt-32">
      <OwnerTabs active="workshop" />
      <h1 className="mt-4 text-3xl font-medium tracking-tight sm:text-4xl">Workshop settings</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Everything the booking page needs, in one place. Nothing here needs a redeploy.
      </p>

      {sp.saved && (
        <p className="mt-6 rounded-xl border border-[#7fd1a3]/40 bg-[#7fd1a3]/10 p-3 text-sm">Saved.</p>
      )}
      {sp.e === "storage" && (
        <p className="mt-6 rounded-xl border border-[#ff8a7a]/40 bg-[#ff8a7a]/10 p-3 text-sm">
          Storage is not connected, so nothing was saved.
        </p>
      )}

      <form method="post" action="/api/owner/workshop/settings" className="mt-8 grid max-w-3xl gap-8">
        <section className="rounded-2xl border border-line bg-panel p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-medium">Your calendar</h2>
            <span className={`font-mono text-xs ${calendarConfigured(s) ? "text-[#7fd1a3]" : "text-faint"}`}>
              {calendarConfigured(s) ? "connected" : "not connected"}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            The read-only address of the calendar the slots come from. In Google Calendar open Settings, pick the
            calendar, scroll to <span className="text-fg">Secret address in iCal format</span> and copy that URL.
          </p>
          <label className={`mt-5 block ${label}`} htmlFor="icsUrl">
            Secret iCal address
          </label>
          <input id="icsUrl" name="icsUrl" defaultValue={s.icsUrl} placeholder="https://calendar.google.com/calendar/ical/.../basic.ics" className={input} />
          <p className={hint}>
            Used only to work out which times are already busy. The page never shows your event titles, only the free
            slots.
          </p>
        </section>

        <section className="rounded-2xl border border-line bg-panel p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-medium">Razorpay</h2>
            <span className={`font-mono text-xs ${paymentConfigured(s) ? "text-[#7fd1a3]" : "text-faint"}`}>
              {paymentConfigured(s) ? "connected" : "not connected"}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Razorpay dashboard, Account and Settings, API Keys, Generate Key. The secret is stored server-side and never
            shown on the page again.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="razorpayKeyId">
                Key ID
              </label>
              <input id="razorpayKeyId" name="razorpayKeyId" defaultValue={s.razorpayKeyId} placeholder="rzp_live_..." className={input} />
            </div>
            <div>
              <label className={label} htmlFor="razorpayKeySecret">
                Key secret
              </label>
              <input
                id="razorpayKeySecret"
                name="razorpayKeySecret"
                type="password"
                placeholder={s.razorpayKeySecret ? "stored, leave blank to keep" : "rzp_live_..."}
                className={input}
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-panel p-6">
          <h2 className="text-base font-medium">When you teach</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Two hour blocks, local time, in 24 hour clock. Nothing is offered outside these hours, and nothing back to
            back.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="weekdayFrom">
                Weekdays from
              </label>
              <input id="weekdayFrom" name="weekdayFrom" type="number" min={0} max={23} defaultValue={s.weekdayFrom} className={input} />
            </div>
            <div>
              <label className={label} htmlFor="weekdayTo">
                Weekdays last ends by
              </label>
              <input id="weekdayTo" name="weekdayTo" type="number" min={1} max={24} defaultValue={s.weekdayTo} className={input} />
            </div>
            <div>
              <label className={label} htmlFor="weekendFrom">
                Weekends from
              </label>
              <input id="weekendFrom" name="weekendFrom" type="number" min={0} max={23} defaultValue={s.weekendFrom} className={input} />
            </div>
            <div>
              <label className={label} htmlFor="weekendTo">
                Weekends last ends by
              </label>
              <input id="weekendTo" name="weekendTo" type="number" min={1} max={24} defaultValue={s.weekendTo} className={input} />
            </div>
            <div>
              <label className={label} htmlFor="daysAhead">
                Days ahead to show
              </label>
              <input id="daysAhead" name="daysAhead" type="number" min={3} max={90} defaultValue={s.daysAhead} className={input} />
            </div>
            <div>
              <label className={label} htmlFor="minNoticeHours">
                Minimum notice, hours
              </label>
              <input id="minNoticeHours" name="minNoticeHours" type="number" min={1} max={168} defaultValue={s.minNoticeHours} className={input} />
            </div>
          </div>
        </section>

        <div>
          <button type="submit" className="h-11 cursor-pointer rounded-full bg-fg px-6 text-sm font-medium text-ink transition-colors hover:bg-signal">
            Save settings
          </button>
        </div>
      </form>

      {feed && (
        <section className="mt-10 max-w-3xl rounded-2xl border border-line p-6">
          <h2 className="text-base font-medium">Put bookings on your phone</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            In Google Calendar, Other calendars, From URL, paste this address once. Every paid session appears there. It
            refreshes on Google&apos;s schedule, so give it a few hours; the list below is always current.
          </p>
          <code className="mt-3 block break-all rounded-xl border border-line-strong bg-ink px-3.5 py-3 font-mono text-xs text-muted">
            {feed}
          </code>
        </section>
      )}
    </Container>
  );
}
