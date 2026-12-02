import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { site } from "@/content/site";
import { OWNER_COOKIE, verifySession } from "@/lib/analytics/server";
import {
  consumeOauthState,
  createJob,
  deleteJob,
  getIdeas,
  getJob,
  getSecrets,
  getVideo,
  newOauthState,
  requeue,
  saveIdeas,
  saveJob,
  saveSecrets,
  saveSettings,
  saveVideo,
} from "@/lib/studio/store";
import { approve, checkInstagram, exchangeInstagramCode, publishYouTube, startInstagram } from "@/lib/studio/publish";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const REDIRECT_URI = `${site.url}/api/studio/youtube-callback`;
const IG_REDIRECT = `${site.url}/api/studio/instagram-callback`;
const back = (req: NextRequest, msg: string) =>
  NextResponse.redirect(new URL(`/owner/studio?msg=${encodeURIComponent(msg)}`, req.url), 303);

async function authed() {
  return verifySession((await cookies()).get(OWNER_COOKIE)?.value);
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;

  if (action === "youtube-connect") {
    if (!(await authed())) return NextResponse.redirect(new URL("/owner", req.url), 303);
    const s = await getSecrets();
    if (!s.ytClientId || !s.ytClientSecret) return back(req, "Add the Google client ID and secret first.");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: s.ytClientId,
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
      scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
      state: await newOauthState(),
    }).toString();
    return NextResponse.redirect(url, 302);
  }

  if (action === "youtube-callback") {
    const code = req.nextUrl.searchParams.get("code");
    const state = req.nextUrl.searchParams.get("state") ?? "";
    if (!code || !(await consumeOauthState(state))) return back(req, "YouTube connection expired. Try again.");
    const s = await getSecrets();
    const tok = (await (
      await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: s.ytClientId ?? "",
          client_secret: s.ytClientSecret ?? "",
          redirect_uri: REDIRECT_URI,
          grant_type: "authorization_code",
        }),
      })
    ).json()) as { access_token?: string; refresh_token?: string; error?: string };
    if (!tok.refresh_token || !tok.access_token) return back(req, `YouTube said: ${tok.error ?? "no refresh token"}`);
    const ch = (await (
      await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
        headers: { Authorization: `Bearer ${tok.access_token}` },
      })
    ).json()) as { items?: Array<{ snippet?: { title?: string } }> };
    await saveSecrets({ ytRefreshToken: tok.refresh_token, ytChannel: ch.items?.[0]?.snippet?.title ?? "Connected" });
    return back(req, "YouTube connected.");
  }

  if (action === "instagram-connect") {
    if (!(await authed())) return NextResponse.redirect(new URL("/owner", req.url), 303);
    const s = await getSecrets();
    if (!s.igAppId || !s.igAppSecret) return back(req, "Add the Instagram app ID and secret first.");
    const url = new URL("https://www.instagram.com/oauth/authorize");
    url.search = new URLSearchParams({
      client_id: s.igAppId,
      redirect_uri: IG_REDIRECT,
      response_type: "code",
      scope: "instagram_business_basic,instagram_business_content_publish",
      state: await newOauthState(),
    }).toString();
    return NextResponse.redirect(url, 302);
  }

  if (action === "instagram-callback") {
    const code = req.nextUrl.searchParams.get("code")?.replace(/#_$/, "");
    const state = req.nextUrl.searchParams.get("state") ?? "";
    if (!code || !(await consumeOauthState(state))) return back(req, "Instagram connection expired. Try again.");
    try {
      const who = await exchangeInstagramCode(code, IG_REDIRECT);
      return back(req, `Instagram connected: @${who}`);
    } catch (e) {
      return back(req, `Instagram said: ${e instanceof Error ? e.message : "error"}`);
    }
  }

  return NextResponse.json({ error: "not found" }, { status: 404 });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  if (!(await authed())) return NextResponse.redirect(new URL("/owner", req.url), 303);
  const { action } = await params;
  const f = await req.formData();
  const str = (k: string) => String(f.get(k) ?? "").trim();

  switch (action) {
    case "keys": {
      const patch: Record<string, string> = {};
      for (const k of ["anthropicKey", "pexelsKey", "ytClientId", "ytClientSecret", "igAppId", "igAppSecret"]) if (str(k)) patch[k] = str(k);
      await saveSecrets(patch);
      return back(req, "Keys saved.");
    }
    case "youtube-disconnect":
      await saveSecrets({ ytRefreshToken: "", ytChannel: "" });
      return back(req, "YouTube disconnected.");
    case "instagram-disconnect":
      await saveSecrets({ igToken: "", igUserId: "", igUsername: "" });
      return back(req, "Instagram disconnected.");
    case "video": {
      const video = await getVideo(str("id"));
      if (!video) return back(req, "That video is gone.");
      const doIt = str("do");
      try {
        if (doIt === "save") {
          video.title = str("title").slice(0, 100) || video.title;
          video.description = str("description").slice(0, 4900);
          await saveVideo(video);
          return back(req, "Saved.");
        }
        if (doIt === "approve") {
          const done = await approve(video);
          const fresh = (await getVideo(video.id)) ?? video;
          await saveVideo({ ...fresh, status: "published" });
          return back(req, `Published to ${done.join(" and ")}.`);
        }
        if (doIt === "discard") {
          await saveVideo({ ...video, status: "discarded" });
          return back(req, "Discarded.");
        }
        if (doIt === "yt-now" || doIt === "yt-schedule") {
          if (video.youtube) return back(req, "Already on YouTube.");
          await publishYouTube(video, doIt === "yt-now" ? "now" : "schedule");
          return back(req, doIt === "yt-now" ? "Uploaded to YouTube." : "Scheduled on YouTube.");
        }
        if (doIt === "ig") {
          if (video.instagram && video.instagram.state !== "failed") return back(req, "Already sent to Instagram.");
          await startInstagram(video);
          return back(req, "Sent to Instagram. It publishes in a minute or two; refresh to see the link.");
        }
        if (doIt === "ig-check") {
          await checkInstagram(video);
          return back(req, "Checked Instagram.");
        }
      } catch (e) {
        await saveVideo({ ...video, error: e instanceof Error ? e.message : "error" });
        return back(req, e instanceof Error ? e.message : "Something failed.");
      }
      return back(req, "Unknown action.");
    }
    case "settings": {
      const slots = str("slots")
        .split(/[,\s]+/)
        .filter((s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s));
      await saveSettings({
        autoPublish: str("autoPublish") === "on",
        autoPerDay: Math.max(0, Math.min(6, Number(str("autoPerDay")) || 0)),
        slots: slots.length ? slots : ["11:30", "19:30"],
        voice: str("voice") || "hm_omega",
        clipCredit: str("clipCredit").slice(0, 300),
      });
      return back(req, "Settings saved.");
    }
    case "pause":
      await saveSettings({ paused: str("paused") === "1" });
      return back(req, str("paused") === "1" ? "Studio paused." : "Studio running.");
    case "explainer": {
      if (!str("topic")) return back(req, "Write a topic first.");
      await createJob("explainer", { topic: str("topic").slice(0, 300), angle: str("angle").slice(0, 300), sourceUrl: str("sourceUrl").slice(0, 500) });
      return back(req, "Explainer queued.");
    }
    case "clips": {
      if (!str("sourceUrl")) return back(req, "Add the stream link.");
      if (str("permission") !== "yes") return back(req, "Confirm you have permission to clip this stream.");
      await createJob("clips", {
        sourceUrl: str("sourceUrl").slice(0, 500),
        creator: str("creator").slice(0, 80),
        permissionNote: str("permissionNote").slice(0, 300),
        count: Math.max(1, Math.min(5, Number(str("count")) || 3)),
      });
      return back(req, "Clip job queued.");
    }
    case "job": {
      const job = await getJob(str("id"));
      if (!job) return back(req, "That job no longer exists.");
      if (str("do") === "retry") await requeue(job);
      if (str("do") === "cancel") await saveJob({ ...job, status: "cancelled" });
      if (str("do") === "delete") await deleteJob(job.id);
      return back(req, "Updated.");
    }
    case "idea": {
      const ideas = await getIdeas();
      const idea = ideas.find((i) => i.id === str("id"));
      if (!idea) return back(req, "That idea is gone.");
      if (str("do") === "make") {
        await createJob("explainer", { topic: idea.title, angle: idea.angle, sourceUrl: idea.url, source: idea.source });
        idea.status = "used";
      } else idea.status = "skipped";
      await saveIdeas(ideas);
      return back(req, str("do") === "make" ? "Queued from idea." : "Idea skipped.");
    }
    default:
      return back(req, "Unknown action.");
  }
}
