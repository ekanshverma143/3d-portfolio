import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { OwnerTabs } from "@/components/owner/owner-tabs";
import { Container } from "@/components/ui";
import { workshop } from "@/content/workshop";
import { OWNER_COOKIE, TZ, verifySession } from "@/lib/analytics/server";
import { loadSignups } from "@/lib/workshop/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Workshop", robots: { index: false, follow: false } };

export default async function OwnerWorkshopPage() {
  const authed = verifySession((await cookies()).get(OWNER_COOKIE)?.value);
  if (!authed) redirect("/owner");

  const { configured, signups } = await loadSignups();
  const seats = workshop.seats;
  const taken = signups.filter((s) => !s.waitlist).length;
  const when = (t: number) =>
    new Date(t).toLocaleString("en-IN", {
      timeZone: TZ,
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

  return (
    <Container className="pt-28 pb-24 sm:pt-32">
      <OwnerTabs active="workshop" />
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">Workshop</h1>
          <p className="mt-2 text-sm text-muted">
            <span className="font-mono tabular-nums text-fg">{taken}</span> of {seats} seats registered
            {signups.length > taken && (
              <>
                {" "}
                · <span className="font-mono tabular-nums text-fg">{signups.length - taken}</span> on the waitlist
              </>
            )}
          </p>
        </div>
        {signups.length > 0 && (
          <a
            href="/api/owner/workshop"
            className="inline-flex items-center gap-2 rounded-full border border-line-strong px-4 py-2 text-sm text-muted transition-colors hover:text-fg"
          >
            Download CSV
          </a>
        )}
      </div>

      {!configured ? (
        <section className="mt-8 rounded-2xl border border-signal/40 bg-signal/10 p-6 text-sm leading-relaxed">
          <h2 className="text-base font-medium">Storage is not connected</h2>
          <p className="mt-2 text-muted">
            Registrations are saved in the same Upstash Redis the visitor stats use. Connect it in Vercel and redeploy,
            and the list appears here.
          </p>
        </section>
      ) : signups.length === 0 ? (
        <section className="mt-8 rounded-2xl border border-line bg-panel p-6">
          <p className="text-sm text-faint">Nobody yet. Names appear here as soon as someone registers.</p>
        </section>
      ) : (
        <section className="mt-8 overflow-x-auto rounded-2xl border border-line bg-panel">
          <table className="w-full min-w-[50rem] text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="px-4 py-3 font-normal">#</th>
                <th className="px-4 py-3 font-normal">Name</th>
                <th className="px-4 py-3 font-normal">Email</th>
                <th className="px-4 py-3 font-normal">WhatsApp</th>
                <th className="px-4 py-3 font-normal">Building</th>
                <th className="px-4 py-3 text-right font-normal">Registered</th>
                <th className="px-4 py-3 font-normal"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {signups.map((s, i) => (
                <tr key={`${s.at}-${i}`} className={s.waitlist ? "text-muted" : undefined}>
                  <td className="px-4 py-3 font-mono text-xs text-faint">{i + 1}</td>
                  <td className="px-4 py-3">
                    {s.name}
                    {s.waitlist && <span className="ml-2 rounded-full border border-line-strong px-2 py-0.5 text-[10px] text-faint">waitlist</span>}
                  </td>
                  <td className="px-4 py-3">
                    <a href={`mailto:${s.email}`} className="link-underline">
                      {s.email}
                    </a>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{s.whatsapp || "—"}</td>
                  <td className="max-w-[16rem] truncate px-4 py-3 text-muted">{s.stack || "—"}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-faint">{when(s.at)}</td>
                  <td className="px-2 py-3 text-right">
                    <form method="post" action="/api/owner/workshop/remove">
                      <input type="hidden" name="key" value={s.id || String(s.at)} />
                      <button
                        type="submit"
                        className="cursor-pointer rounded-full border border-line-strong px-3 py-1 text-xs text-muted transition-colors hover:border-[#ff8a7a]/60 hover:text-[#ff8a7a]"
                      >
                        Remove
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="mt-6 text-xs text-faint">
        Everyone here registered free. The fee is collected separately once the twenty seats are in.
      </p>
    </Container>
  );
}
