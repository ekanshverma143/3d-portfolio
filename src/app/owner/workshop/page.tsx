import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OwnerTabs } from "@/components/owner/owner-tabs";
import { CancelButton } from "@/components/workshop/cancel-button";
import { Container } from "@/components/ui";
import { site } from "@/content/site";
import { OWNER_COOKIE, TZ, verifySession } from "@/lib/analytics/server";
import { loadBookings } from "@/lib/workshop/bookings";
import { calendarConfigured, loadSettings, paymentConfigured } from "@/lib/workshop/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Workshop", robots: { index: false, follow: false } };

const when = (ms: number) =>
  new Date(ms).toLocaleString("en-IN", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

export default async function OwnerWorkshopPage() {
  const authed = verifySession((await cookies()).get(OWNER_COOKIE)?.value);
  if (!authed) redirect("/owner");

  const settings = await loadSettings();
  const { configured, bookings } = await loadBookings();
  const paid = bookings.filter((b) => b.status === "paid");
  const revenue = paid.reduce((sum, b) => sum + b.amount, 0);
  const upcoming = [...paid].sort((a, b) => a.start - b.start);
  const pending = bookings.filter((b) => b.status === "pending");
  const feed = settings.feedKey ? `${site.url}/api/workshop/feed?key=${settings.feedKey}` : "";

  return (
    <Container className="pt-28 pb-24 sm:pt-32">
      <OwnerTabs active="workshop" />
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">Workshop</h1>
          <p className="mt-2 text-sm text-muted">
            <span className="font-mono tabular-nums text-fg">{paid.length}</span> booked ·{" "}
            <span className="font-mono tabular-nums text-fg">₹{revenue.toLocaleString("en-IN")}</span> collected
            {pending.length > 0 && <> · {pending.length} unpaid hold</>}
          </p>
        </div>
        <Link
          href="/owner/workshop/settings"
          className="inline-flex items-center gap-2 rounded-full border border-line-strong px-4 py-2 text-sm text-muted transition-colors hover:text-fg"
        >
          Settings
        </Link>
      </div>

      <div className="mt-6 flex flex-wrap gap-3 text-xs">
        <span className={`rounded-full border px-3 py-1 ${calendarConfigured(settings) ? "border-[#7fd1a3]/40 text-[#7fd1a3]" : "border-signal/40 text-signal"}`}>
          calendar {calendarConfigured(settings) ? "connected" : "not connected"}
        </span>
        <span className={`rounded-full border px-3 py-1 ${paymentConfigured(settings) ? "border-[#7fd1a3]/40 text-[#7fd1a3]" : "border-signal/40 text-signal"}`}>
          payments {paymentConfigured(settings) ? "connected" : "not connected"}
        </span>
      </div>

      {!configured ? (
        <section className="mt-8 rounded-2xl border border-signal/40 bg-signal/10 p-6 text-sm leading-relaxed">
          <h2 className="text-base font-medium">Storage is not connected</h2>
          <p className="mt-2 text-muted">
            Bookings are saved in the same Upstash Redis the visitor stats use. Connect it in Vercel and redeploy.
          </p>
        </section>
      ) : bookings.length === 0 ? (
        <section className="mt-8 rounded-2xl border border-line bg-panel p-6">
          <p className="text-sm text-faint">No bookings yet.</p>
        </section>
      ) : (
        <section className="mt-8 overflow-x-auto rounded-2xl border border-line bg-panel">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="px-4 py-3 font-normal">Slot</th>
                <th className="px-4 py-3 font-normal">Name</th>
                <th className="px-4 py-3 font-normal">Email</th>
                <th className="px-4 py-3 font-normal">WhatsApp</th>
                <th className="px-4 py-3 font-normal">Working on</th>
                <th className="px-4 py-3 text-right font-normal">Status</th>
                <th className="px-4 py-3 text-right font-normal">Free the slot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...upcoming, ...pending].map((b) => (
                <tr key={b.id} className={b.status === "paid" ? undefined : "text-muted"}>
                  <td className="px-4 py-3 font-mono text-xs">{when(b.start)}</td>
                  <td className="px-4 py-3">{b.name}</td>
                  <td className="px-4 py-3">
                    <a href={`mailto:${b.email}`} className="link-underline">
                      {b.email}
                    </a>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{b.whatsapp || "—"}</td>
                  <td className="max-w-[16rem] truncate px-4 py-3 text-muted">{b.focus || "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <span className={b.status === "paid" ? "text-[#7fd1a3]" : "text-signal"}>
                      {b.status === "paid" ? `₹${b.amount.toLocaleString("en-IN")} paid` : "unpaid hold"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <CancelButton id={b.id} label={b.name} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {feed && (
        <p className="mt-6 text-xs leading-relaxed text-faint">
          Calendar feed for your phone: <code className="break-all">{feed}</code>. Add it once in Google Calendar under
          Other calendars, From URL.
        </p>
      )}
    </Container>
  );
}
