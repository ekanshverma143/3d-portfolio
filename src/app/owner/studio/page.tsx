import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { OwnerTabs } from "@/components/owner/owner-tabs";
import { Container } from "@/components/ui";
import { site } from "@/content/site";
import { OWNER_COOKIE, TZ, getRedis, verifySession } from "@/lib/analytics/server";
import { checkInstagram, refreshStats } from "@/lib/studio/publish";
import { getSecrets, listJobs, listVideos, type Video } from "@/lib/studio/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata: Metadata = { title: "Studio", robots: { index: false, follow: false } };

const when = (t: number | string) =>
  new Date(t).toLocaleString("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const n = (x?: number) => (x ?? 0).toLocaleString("en-IN");

const input =
  "mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-ink px-3.5 text-[15px] outline-none placeholder:text-faint focus:border-signal";
const btn = "h-11 cursor-pointer rounded-full bg-fg px-5 text-sm font-medium text-ink transition-colors hover:bg-signal disabled:cursor-not-allowed disabled:opacity-40";
const ghost = "h-11 cursor-pointer rounded-full border border-line-strong px-5 text-sm text-muted hover:text-fg";
// The blob store answers ?download=1 with Content-Disposition: attachment, so the file saves instead of playing.
const downloadHref = (url: string) => `${url}${url.includes("?") ? "&" : "?"}download=1`;
const card = "min-w-0 rounded-2xl border border-line bg-panel p-5 sm:p-6";

function Conn({ name, connected, who, connectHref, disconnectAction, canConnect }: { name: string; connected: boolean; who?: string; connectHref: string; disconnectAction: string; canConnect: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-ink px-4 py-3">
      <div className="flex items-center gap-3">
        <span className={`size-2.5 rounded-full ${connected ? "bg-[#34d399]" : "bg-line-strong"}`} />
        <div>
          <p className="text-[15px] font-medium">{name}</p>
          <p className="text-xs text-muted">{connected ? `Connected${who ? ` · ${who}` : ""}` : canConnect ? "Not connected" : "Add the app keys in Setup first"}</p>
        </div>
      </div>
      {connected ? (
        <form method="post" action={disconnectAction}>
          <button className="h-9 cursor-pointer rounded-full border border-line-strong px-3.5 text-sm text-muted hover:text-fg">Disconnect</button>
        </form>
      ) : canConnect ? (
        <a href={connectHref} className="inline-flex h-9 items-center rounded-full bg-fg px-4 text-sm font-medium text-ink hover:bg-signal">
          Connect
        </a>
      ) : null}
    </div>
  );
}

function ReviewCard({ v, canPublish }: { v: Video; canPublish: boolean }) {
  return (
    <li className="min-w-0 rounded-2xl border border-line bg-ink p-3">
      <video src={v.blobUrl} controls playsInline preload="metadata" className="mx-auto aspect-[9/16] max-h-[560px] w-full rounded-xl bg-black object-contain" />
      <p className="mt-3 text-[15px] font-medium leading-snug">{v.title}</p>
      <p className="mt-1 line-clamp-3 text-sm text-muted">{v.description}</p>
      {v.error && <p className="mt-2 text-sm text-[#ff8a7a]">{v.error}</p>}
      <div className="mt-3 flex gap-2">
        <form method="post" action="/api/studio/video" className="flex-1">
          <input type="hidden" name="id" value={v.id} />
          <input type="hidden" name="do" value="approve" />
          <button disabled={!canPublish} className={`${btn} w-full`}>
            Approve &amp; publish
          </button>
        </form>
        <form method="post" action="/api/studio/video">
          <input type="hidden" name="id" value={v.id} />
          <input type="hidden" name="do" value="discard" />
          <button className={ghost}>Reject</button>
        </form>
      </div>
      <a href={downloadHref(v.blobUrl)} className={`${ghost} mt-2 inline-flex w-full items-center justify-center`}>
        Download for Instagram
      </a>
      <p className="mt-2 font-mono text-[11px] text-faint">
        {v.kind === "clip" ? "Clip" : "Short"} · made {when(v.createdAt)}
        {v.durationSec ? ` · ${Math.round(v.durationSec)}s` : ""}
      </p>
    </li>
  );
}

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  if (!verifySession((await cookies()).get(OWNER_COOKIE)?.value)) redirect("/owner");
  const { msg } = await searchParams;
  if (!getRedis()) redirect("/owner");

  const [secrets, jobs, all] = await Promise.all([getSecrets(), listJobs(20), listVideos(60)]);
  const checked = await Promise.all(all.map((v) => (v.instagram?.state === "processing" ? checkInstagram(v).catch(() => v) : v)));
  const videos = await refreshStats(checked).catch(() => checked);

  const yt = Boolean(secrets.ytRefreshToken);
  const ig = Boolean(secrets.igToken);
  const making = jobs.filter((j) => j.status === "queued" || j.status === "working" || (j.status === "failed" && Date.now() - j.updatedAt < 2 * 86_400_000));
  const review = videos.filter((v) => v.status === "review");
  const published = videos
    .filter((v) => v.status === "published")
    .map((v) => ({ v, total: (v.stats?.yt?.views ?? 0) + (v.stats?.ig?.views ?? 0) }))
    .sort((a, b) => b.total - a.total);
  const best = Math.max(1, ...published.map((p) => p.total));

  return (
    <Container className="pt-28 pb-24 sm:pt-32">
      <OwnerTabs active="studio" />
      <h1 className="mt-4 text-3xl font-medium tracking-tight sm:text-4xl">Studio</h1>
      <p className="mt-1 text-sm text-muted">Shorts and Reels made in chat with Claude. Watch, approve, and see which ones work.</p>
      {msg && <p className="mt-5 rounded-xl border border-line-strong bg-panel px-4 py-3 text-sm">{msg}</p>}

      <section className={`${card} mt-6`}>
        <h2 className="text-sm font-medium">Connections</h2>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <Conn
            name="YouTube Shorts"
            connected={yt}
            who={secrets.ytChannel}
            connectHref="/api/studio/youtube-connect"
            disconnectAction="/api/studio/youtube-disconnect"
            canConnect={Boolean(secrets.ytClientId && secrets.ytClientSecret)}
          />
          <Conn
            name="Instagram Reels"
            connected={ig}
            who={secrets.igUsername ? `@${secrets.igUsername}` : undefined}
            connectHref="/api/studio/instagram-connect"
            disconnectAction="/api/studio/instagram-disconnect"
            canConnect={Boolean(secrets.igAppId && secrets.igAppSecret)}
          />
        </div>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted hover:text-fg">Setup (one-time app keys)</summary>
          <form method="post" action="/api/studio/keys" className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="block">
              Google client ID {secrets.ytClientId && <span className="text-[#7fd1a3]">· saved</span>}
              <input name="ytClientId" autoComplete="off" className={input} />
            </label>
            <label className="block">
              Google client secret
              <input name="ytClientSecret" type="password" autoComplete="off" className={input} />
            </label>
            <label className="block">
              Instagram app ID {secrets.igAppId && <span className="text-[#7fd1a3]">· saved</span>}
              <input name="igAppId" autoComplete="off" className={input} />
            </label>
            <label className="block">
              Instagram app secret
              <input name="igAppSecret" type="password" autoComplete="off" className={input} />
            </label>
            <p className="text-xs leading-relaxed text-faint md:col-span-2">
              Redirect URIs to register: <span className="font-mono text-muted">{site.url}/api/studio/youtube-callback</span> (Google) and{" "}
              <span className="font-mono text-muted">{site.url}/api/studio/instagram-callback</span> (Instagram). Empty fields keep what is saved.
            </p>
            <div className="md:col-span-2">
              <button className={btn}>Save</button>
            </div>
          </form>
        </details>
      </section>

      {making.length > 0 && (
        <section className={`${card} mt-3`}>
          <h2 className="text-sm font-medium">Being made</h2>
          <ul className="mt-3 divide-y divide-line">
            {making.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0 truncate">{String(j.input.topic ?? "Video")}</span>
                <span className={`font-mono text-[11px] ${j.status === "failed" ? "text-[#ff8a7a]" : "text-[#9db6ec]"}`}>
                  {j.status === "failed" ? `failed: ${j.error ?? ""}` : j.status === "queued" ? "queued" : (j.step ?? "rendering")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${card} mt-3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">Waiting for your approval</h2>
          <p className="font-mono text-[11px] text-faint">{review.length} to watch</p>
        </div>
        {review.length === 0 ? (
          <p className="mt-4 text-sm text-faint">Nothing waiting. Ask Claude in chat for the next batch.</p>
        ) : (
          <>
            {!yt && !ig && <p className="mt-3 text-sm text-signal">Connect YouTube or Instagram above to enable Approve.</p>}
            <ul className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {review.map((v) => (
                <ReviewCard key={v.id} v={v} canPublish={yt || ig} />
              ))}
            </ul>
          </>
        )}
      </section>

      <section className={`${card} mt-3`}>
        <h2 className="text-sm font-medium">What&apos;s working</h2>
        {published.length === 0 ? (
          <p className="mt-4 text-sm text-faint">Published videos show their views here, best first.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {published.map(({ v, total }, i) => (
              <li key={v.id} className="relative overflow-hidden rounded-xl border border-line bg-ink">
                <span className="absolute inset-y-0 left-0 bg-[#5b84d6]/15" style={{ width: `${(total / best) * 100}%` }} />
                <div className="relative grid gap-2 px-4 py-3 sm:grid-cols-[2rem_1fr_auto] sm:items-center sm:gap-4">
                  <span className="font-mono text-xs text-faint">#{i + 1}</span>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium">{v.title}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted">
                      {v.youtube && (
                        <a href={v.youtube.url} target="_blank" rel="noopener noreferrer" className="hover:text-fg">
                          YouTube: {n(v.stats?.yt?.views)} views · {n(v.stats?.yt?.likes)} likes · {n(v.stats?.yt?.comments)} comments
                        </a>
                      )}
                      {v.instagram?.permalink && (
                        <a href={v.instagram.permalink} target="_blank" rel="noopener noreferrer" className="hover:text-fg">
                          Instagram: {n(v.stats?.ig?.views)} views · {n(v.stats?.ig?.likes)} likes · {n(v.stats?.ig?.shares)} shares
                        </a>
                      )}
                      {v.instagram?.state === "processing" && <span>Instagram processing</span>}
                      {v.blobUrl && (
                        <a href={downloadHref(v.blobUrl)} className="hover:text-fg">
                          Download
                        </a>
                      )}
                    </p>
                  </div>
                  <span className="font-mono text-sm tabular-nums">{n(total)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
        {yt && (
          <p className="mt-4 text-xs leading-relaxed text-faint">
            Until Google approves the upload app, YouTube keeps new uploads private: open each one in YouTube Studio and set it to Public once.
          </p>
        )}
      </section>
    </Container>
  );
}
