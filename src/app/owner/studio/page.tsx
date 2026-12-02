import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { OwnerTabs } from "@/components/owner/owner-tabs";
import { Container } from "@/components/ui";
import { site } from "@/content/site";
import { OWNER_COOKIE, TZ, getRedis, verifySession } from "@/lib/analytics/server";
import { checkInstagram } from "@/lib/studio/publish";
import { getIdeas, getSecrets, getSettings, getWorkerState, listJobs, listVideos, type Job, type Video } from "@/lib/studio/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Studio", robots: { index: false, follow: false } };

const WORKFLOW_URL = "https://github.com/ekanshverma143/shorts-factory/actions/workflows/worker.yml";
const VOICES = [
  ["hm_omega", "Kokoro Hindi, male (Omega)"],
  ["hm_psi", "Kokoro Hindi, male (Psi)"],
  ["hf_alpha", "Kokoro Hindi, female (Alpha)"],
  ["hf_beta", "Kokoro Hindi, female (Beta)"],
  ["hi-IN-MadhurNeural", "Microsoft Hindi, male (Madhur)"],
  ["hi-IN-SwaraNeural", "Microsoft Hindi, female (Swara)"],
  ["en-IN-PrabhatNeural", "Microsoft Indian English, male (Prabhat)"],
  ["en-IN-NeerjaNeural", "Microsoft Indian English, female (Neerja)"],
] as const;

const when = (t: number | string) =>
  new Date(t).toLocaleString("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

function ago(t?: number) {
  if (!t) return "never";
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

const input =
  "mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-ink px-3.5 text-[15px] outline-none placeholder:text-faint focus:border-signal";
const btn = "h-11 cursor-pointer rounded-full bg-fg px-5 text-sm font-medium text-ink transition-colors hover:bg-signal";
const ghost = "h-9 cursor-pointer rounded-full border border-line-strong px-3.5 text-sm text-muted hover:text-fg";
const card = "min-w-0 rounded-2xl border border-line bg-panel p-5 sm:p-6";

function StatusPill({ job }: { job: Job }) {
  const map: Record<Job["status"], string> = {
    queued: "border-line-strong text-muted",
    working: "border-[#5b84d6] text-[#9db6ec]",
    done: "border-[#4f9d74] text-[#7fd1a3]",
    failed: "border-[#b5574b] text-[#ff8a7a]",
    cancelled: "border-line text-faint",
  };
  return <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${map[job.status]}`}>{job.status}</span>;
}

function ReviewCard({ v, canYt, canIg }: { v: Video; canYt: boolean; canIg: boolean }) {
  const act = (doIt: string, label: string, primary = false, disabled = false) => (
    <form method="post" action="/api/studio/video">
      <input type="hidden" name="id" value={v.id} />
      <input type="hidden" name="do" value={doIt} />
      <button disabled={disabled} className={`${primary ? btn : ghost} disabled:cursor-not-allowed disabled:opacity-40`}>
        {label}
      </button>
    </form>
  );
  return (
    <li className="min-w-0 rounded-2xl border border-line bg-ink p-3">
      <video src={v.blobUrl} controls playsInline preload="metadata" className="mx-auto aspect-[9/16] max-h-[520px] w-full rounded-xl bg-black object-contain" />
      <form method="post" action="/api/studio/video" className="mt-3 space-y-2">
        <input type="hidden" name="id" value={v.id} />
        <input type="hidden" name="do" value="save" />
        <input name="title" defaultValue={v.title} maxLength={100} className={input} />
        <textarea name="description" defaultValue={v.description} rows={3} className={`${input} h-auto py-2.5`} />
        <button className={ghost}>Save text</button>
      </form>
      {v.error && <p className="mt-2 text-sm text-[#ff8a7a]">{v.error}</p>}
      {v.instagram?.state === "processing" && <p className="mt-2 text-sm text-[#9db6ec]">Instagram is processing the reel.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {act("yt-now", v.youtube ? "On YouTube" : "Upload to YouTube now", true, !canYt || Boolean(v.youtube))}
        {act("yt-schedule", "Schedule on YouTube", false, !canYt || Boolean(v.youtube))}
        {act("ig", v.instagram ? "Sent to Instagram" : "Post to Instagram Reels", false, !canIg || Boolean(v.instagram && v.instagram.state !== "failed"))}
        {act("discard", "Discard")}
      </div>
      <p className="mt-2 font-mono text-[11px] text-faint">
        {v.kind === "clip" ? "Clip" : "Explainer"} · {when(v.createdAt)}
        {v.durationSec ? ` · ${Math.round(v.durationSec)}s` : ""}
      </p>
    </li>
  );
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      <span className={`flex size-5 items-center justify-center rounded-full text-[11px] ${ok ? "bg-[#4f9d74]/25 text-[#7fd1a3]" : "bg-line-strong text-faint"}`}>
        {ok ? "✓" : "·"}
      </span>
      <span className={ok ? "text-fg" : "text-muted"}>{label}</span>
    </li>
  );
}

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  if (!verifySession((await cookies()).get(OWNER_COOKIE)?.value)) redirect("/owner");
  const { msg } = await searchParams;

  if (!getRedis()) {
    return (
      <Container className="pt-28 pb-24 sm:pt-32">
        <OwnerTabs active="studio" />
        <p className="mt-8 text-muted">Connect storage first (see the Visitors tab).</p>
      </Container>
    );
  }

  const [settings, secrets, jobs, ideas, worker, allVideos] = await Promise.all([
    getSettings(),
    getSecrets(),
    listJobs(40),
    getIdeas(),
    getWorkerState(),
    listVideos(40),
  ]);
  const videos = await Promise.all(
    allVideos.map((v) => (v.instagram?.state === "processing" ? checkInstagram(v).catch(() => v) : Promise.resolve(v))),
  );
  const toReview = videos.filter((v) => v.status === "review");
  const published = videos.filter((v) => v.status === "published").slice(0, 12);
  const freshIdeas = ideas.filter((i) => i.status === "new").slice(0, 8);
  const ready = {
    anthropic: Boolean(secrets.anthropicKey),
    pexels: Boolean(secrets.pexelsKey),
    google: Boolean(secrets.ytClientId && secrets.ytClientSecret),
    youtube: Boolean(secrets.ytRefreshToken),
    igApp: Boolean(secrets.igAppId && secrets.igAppSecret),
    instagram: Boolean(secrets.igToken),
    worker: Boolean(worker && Date.now() - worker.lastSeen < 3 * 3600_000),
  };

  return (
    <Container className="pt-28 pb-24 sm:pt-32">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <OwnerTabs active="studio" />
          <h1 className="mt-4 text-3xl font-medium tracking-tight sm:text-4xl">Studio</h1>
          <p className="mt-1 text-sm text-muted">Hinglish Shorts on what is happening in tech and the markets, plus clips from streams you have permission to use.</p>
        </div>
        <form method="post" action="/api/studio/pause">
          <input type="hidden" name="paused" value={settings.paused ? "0" : "1"} />
          <button type="submit" className={settings.paused ? btn : ghost}>
            {settings.paused ? "Resume studio" : "Pause everything"}
          </button>
        </form>
      </div>

      {msg && <p className="mt-5 rounded-xl border border-line-strong bg-panel px-4 py-3 text-sm">{msg}</p>}
      {settings.paused && (
        <p className="mt-5 rounded-xl border border-signal/40 bg-signal/10 px-4 py-3 text-sm">Paused. The worker will not start new jobs until you resume.</p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-[1fr_1.2fr]">
        <section className={card}>
          <h2 className="text-sm font-medium">Status</h2>
          <ul className="mt-4 space-y-2.5">
            <Check ok={ready.worker} label={`Worker ${worker ? `last seen ${ago(worker.lastSeen)}` : "has not checked in yet"}`} />
            <Check ok={ready.youtube} label={ready.youtube ? `YouTube: ${secrets.ytChannel}` : "YouTube not connected"} />
            <Check ok={ready.instagram} label={ready.instagram ? `Instagram: @${secrets.igUsername}` : "Instagram not connected"} />
            <Check ok={ready.anthropic} label="Claude API key" />
            <Check ok={ready.pexels} label="Pexels key (optional, real-world footage)" />
          </ul>
          <div className="mt-5 flex flex-wrap gap-2">
            {ready.google && !ready.youtube && (
              <a href="/api/studio/youtube-connect" className={`${btn} inline-flex items-center`}>
                Connect YouTube
              </a>
            )}
            {ready.youtube && (
              <form method="post" action="/api/studio/youtube-disconnect">
                <button className={ghost}>Disconnect YouTube</button>
              </form>
            )}
            {ready.igApp && !ready.instagram && (
              <a href="/api/studio/instagram-connect" className={`${btn} inline-flex items-center`}>
                Connect Instagram
              </a>
            )}
            {ready.instagram && (
              <form method="post" action="/api/studio/instagram-disconnect">
                <button className={ghost}>Disconnect Instagram</button>
              </form>
            )}
            <a href={WORKFLOW_URL} target="_blank" rel="noopener noreferrer" className={`${ghost} inline-flex items-center`}>
              Run worker now ↗
            </a>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-faint">
            The worker runs on GitHub every hour, renders queued jobs and puts the videos in Review below. YouTube keeps API uploads private until Google approves the upload app; until then, switch them to public in YouTube Studio.
          </p>
        </section>

        <section className={card}>
          <h2 className="text-sm font-medium">Make a Short</h2>
          <form method="post" action="/api/studio/explainer" className="mt-4 space-y-3">
            <label className="block text-sm">
              Topic or headline
              <input name="topic" required placeholder="e.g. Why chip stocks jumped today" className={input} />
            </label>
            <label className="block text-sm">
              Angle (optional)
              <input name="angle" placeholder="e.g. explain it for someone new to investing" className={input} />
            </label>
            <label className="block text-sm">
              Source link (optional)
              <input name="sourceUrl" type="url" placeholder="https://" className={input} />
            </label>
            <button className={btn}>Queue explainer</button>
          </form>
        </section>
      </div>

      <section className={`${card} mt-3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">Review</h2>
          <p className="font-mono text-[11px] text-faint">{toReview.length} waiting</p>
        </div>
        {toReview.length === 0 ? (
          <p className="mt-4 text-sm text-faint">Rendered videos appear here for a final check before they go out.</p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {toReview.map((v) => (
              <ReviewCard key={v.id} v={v} canYt={ready.youtube} canIg={ready.instagram} />
            ))}
          </ul>
        )}
        {published.length > 0 && (
          <>
            <h3 className="mt-7 text-xs text-muted">Recently published</h3>
            <ul className="mt-2 divide-y divide-line">
              {published.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <span className="min-w-0 truncate">{v.title}</span>
                  <span className="flex flex-wrap gap-3 font-mono text-[11px]">
                    {v.youtube && (
                      <a href={v.youtube.url} target="_blank" rel="noopener noreferrer" className="text-fg underline decoration-signal underline-offset-2">
                        YouTube{v.youtube.publishAt ? ` · ${when(v.youtube.publishAt)}` : ""}
                      </a>
                    )}
                    {v.instagram?.permalink && (
                      <a href={v.instagram.permalink} target="_blank" rel="noopener noreferrer" className="text-fg underline decoration-signal underline-offset-2">
                        Instagram
                      </a>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className={`${card} mt-3`}>
        <h2 className="text-sm font-medium">Clips from a stream</h2>
        <p className="mt-1 text-sm text-muted">
          Only for streams you may clip: a clipping campaign you joined, Creative Commons videos, or your own. Reposting other people&apos;s streams without permission gets claimed and can end the channel.
        </p>
        <form method="post" action="/api/studio/clips" className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm sm:col-span-2">
            Stream or video link
            <input name="sourceUrl" type="url" required placeholder="Twitch VOD, Kick VOD, direct file or Drive link from the campaign" className={input} />
          </label>
          <label className="block text-sm">
            Creator name (for credit)
            <input name="creator" placeholder="e.g. the streamer's channel" className={input} />
          </label>
          <label className="block text-sm">
            Clips to make
            <input name="count" type="number" min={1} max={5} defaultValue={3} className={input} />
          </label>
          <label className="block text-sm sm:col-span-2">
            Permission (campaign name, link or licence)
            <input name="permissionNote" placeholder="e.g. Whop campaign: ..." className={input} />
          </label>
          <label className="flex items-center gap-2.5 text-sm sm:col-span-2">
            <input type="checkbox" name="permission" value="yes" className="size-4 accent-[#ffb35c]" />I have permission to clip and post this content.
          </label>
          <div className="sm:col-span-2">
            <button className={btn}>Queue clips</button>
          </div>
        </form>
      </section>

      <section className={`${card} mt-3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">Trending ideas</h2>
          <p className="font-mono text-[11px] text-faint">Refreshed by the worker {ago(worker?.ideasAt)}</p>
        </div>
        {freshIdeas.length === 0 ? (
          <p className="mt-4 text-sm text-faint">No ideas yet. The worker collects them from tech and market news once a day.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {freshIdeas.map((idea) => (
              <li key={idea.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium">{idea.title}</p>
                  <p className="mt-0.5 text-sm text-muted">{idea.angle}</p>
                  <a href={idea.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-block truncate font-mono text-[11px] text-faint hover:text-fg">
                    {idea.source}
                  </a>
                </div>
                <div className="flex gap-2">
                  <form method="post" action="/api/studio/idea">
                    <input type="hidden" name="id" value={idea.id} />
                    <input type="hidden" name="do" value="make" />
                    <button className="h-9 cursor-pointer rounded-full bg-fg px-3.5 text-sm text-ink hover:bg-signal">Make it</button>
                  </form>
                  <form method="post" action="/api/studio/idea">
                    <input type="hidden" name="id" value={idea.id} />
                    <input type="hidden" name="do" value="skip" />
                    <button className={ghost}>Skip</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${card} mt-3`}>
        <h2 className="text-sm font-medium">Queue and history</h2>
        {jobs.length === 0 ? (
          <p className="mt-4 text-sm text-faint">Nothing queued yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {jobs.map((job) => (
              <li key={job.id} className="py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill job={job} />
                  <span className="font-mono text-[11px] text-faint">
                    {job.type === "clips" ? "Clips" : "Explainer"}
                    {job.auto ? " · auto" : ""}
                    {job.input.by === "claude" ? " · written by Claude" : ""} · {when(job.createdAt)}
                  </span>
                </div>
                <p className="mt-1.5 truncate text-[15px]">{String(job.input.topic ?? job.input.creator ?? job.input.sourceUrl ?? "")}</p>
                {job.step && job.status === "working" && <p className="mt-0.5 text-sm text-[#9db6ec]">{job.step}</p>}
                {job.error && <p className="mt-0.5 text-sm text-[#ff8a7a]">{job.error}</p>}
                {job.outputs.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {job.outputs.map((o) => (
                      <li key={o.videoId} className="text-sm">
                        <a href={o.url} target="_blank" rel="noopener noreferrer" className="text-fg underline decoration-signal underline-offset-2">
                          {o.title}
                        </a>
                        {o.publishAt && <span className="ml-2 font-mono text-[11px] text-faint">scheduled {when(o.publishAt)}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-2 flex gap-2">
                  {(job.status === "failed" || job.status === "cancelled") && (
                    <form method="post" action="/api/studio/job">
                      <input type="hidden" name="id" value={job.id} />
                      <input type="hidden" name="do" value="retry" />
                      <button className={ghost}>Retry</button>
                    </form>
                  )}
                  {job.status === "queued" && (
                    <form method="post" action="/api/studio/job">
                      <input type="hidden" name="id" value={job.id} />
                      <input type="hidden" name="do" value="cancel" />
                      <button className={ghost}>Cancel</button>
                    </form>
                  )}
                  {job.status !== "working" && (
                    <form method="post" action="/api/studio/job">
                      <input type="hidden" name="id" value={job.id} />
                      <input type="hidden" name="do" value="delete" />
                      <button className={ghost}>Delete</button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-sm font-medium">Schedule and voice</h2>
          <form method="post" action="/api/studio/settings" className="mt-4 space-y-3">
            <label className="block text-sm">
              Publish times (IST, comma separated)
              <input name="slots" defaultValue={settings.slots.join(", ")} className={input} />
            </label>
            <label className="flex items-center gap-2.5 text-sm">
              <input type="checkbox" name="autoPublish" defaultChecked={settings.autoPublish} className="size-4 accent-[#ffb35c]" />
              Auto-publish: schedule finished videos on YouTube without waiting for review
            </label>
            <label className="block text-sm">
              Automatic explainers per day from trending ideas (0 = off)
              <input name="autoPerDay" type="number" min={0} max={6} defaultValue={settings.autoPerDay} className={input} />
            </label>
            <label className="block text-sm">
              Voice
              <select name="voice" defaultValue={settings.voice} className={input}>
                {VOICES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              Extra line for clip descriptions (campaign tags, links)
              <input name="clipCredit" defaultValue={settings.clipCredit} className={input} />
            </label>
            <button className={btn}>Save</button>
          </form>
        </section>

        <section className={card}>
          <h2 className="text-sm font-medium">Keys</h2>
          <p className="mt-1 text-sm text-muted">Saved privately for the worker. Leave a field empty to keep what is saved.</p>
          <form method="post" action="/api/studio/keys" className="mt-4 space-y-3">
            <label className="block text-sm">
              Claude API key {ready.anthropic && <span className="text-[#7fd1a3]">· saved</span>}
              <input name="anthropicKey" type="password" autoComplete="off" placeholder="sk-ant-..." className={input} />
            </label>
            <label className="block text-sm">
              Pexels API key (optional) {ready.pexels && <span className="text-[#7fd1a3]">· saved</span>}
              <input name="pexelsKey" type="password" autoComplete="off" className={input} />
            </label>
            <label className="block text-sm">
              Google OAuth client ID {ready.google && <span className="text-[#7fd1a3]">· saved</span>}
              <input name="ytClientId" autoComplete="off" placeholder="...apps.googleusercontent.com" className={input} />
            </label>
            <label className="block text-sm">
              Google OAuth client secret
              <input name="ytClientSecret" type="password" autoComplete="off" className={input} />
            </label>
            <label className="block text-sm">
              Instagram app ID {ready.igApp && <span className="text-[#7fd1a3]">· saved</span>}
              <input name="igAppId" autoComplete="off" className={input} />
            </label>
            <label className="block text-sm">
              Instagram app secret
              <input name="igAppSecret" type="password" autoComplete="off" className={input} />
            </label>
            <p className="text-xs leading-relaxed text-faint">
              Instagram redirect URI: <span className="font-mono text-muted">{site.url}/api/studio/instagram-callback</span>
            </p>
            <p className="text-xs leading-relaxed text-faint">
              Google redirect URI to register: <span className="font-mono text-muted">{site.url}/api/studio/youtube-callback</span>
            </p>
            <button className={btn}>Save keys</button>
          </form>
        </section>
      </div>
    </Container>
  );
}
