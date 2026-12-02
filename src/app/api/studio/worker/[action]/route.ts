import { NextResponse, type NextRequest } from "next/server";
import {
  addIdeas,
  autoCreateFromIdeas,
  claimJob,
  getJob,
  getSecrets,
  getSettings,
  getVideo,
  getWorkerState,
  listVideos,
  enqueueScript,
  newScriptIds,
  queueLength,
  reserveSlot,
  saveJob,
  saveVideo,
  touchWorker,
  verifyWorker,
  youtubeAccessToken,
  type Job,
  type Output,
  type Video,
} from "@/lib/studio/store";
import { checkInstagram, publishYouTube } from "@/lib/studio/publish";
import { randomUUID } from "node:crypto";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ok = (data: unknown) => NextResponse.json(data);
const bad = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const raw = await req.text();
  if (!verifyWorker(req, raw)) return bad(401, "bad signature");
  const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};

  try {
    switch (action) {
      case "claim": {
        const settings = await getSettings();
        await touchWorker({ note: String(body.note ?? "polling") });
        if (settings.paused) return ok({ job: null, paused: true });
        await autoCreateFromIdeas(settings);
        const job = await claimJob();
        if (!job) return ok({ job: null });
        const secrets = await getSecrets();
        return ok({
          job,
          settings,
          keys: { anthropic: secrets.anthropicKey ?? null, pexels: secrets.pexelsKey ?? null },
          youtube: Boolean(secrets.ytRefreshToken),
        });
      }
      case "peek": {
        const settings = await getSettings();
        const secrets = await getSecrets();
        const state = await getWorkerState();
        await touchWorker({ note: "peek" });
        if (!settings.paused) await autoCreateFromIdeas(settings);
        const ideasDue =
          !settings.paused && Boolean(secrets.anthropicKey) && (!state?.ideasAt || Date.now() - state.ideasAt > 12 * 3600_000);
        const scriptIds = Array.isArray(body.scriptIds) ? (body.scriptIds as string[]).slice(0, 200) : [];
        const newScripts = (await newScriptIds(scriptIds)).length;
        return ok({ queued: settings.paused ? 0 : await queueLength(), newScripts, ideasDue, settings, keys: { anthropic: secrets.anthropicKey ?? null } });
      }
      case "update": {
        const job = await getJob(String(body.id));
        if (!job) return bad(404, "no such job");
        const patch = body as Partial<Job> & { output?: Output };
        if (patch.status) job.status = patch.status;
        if (patch.step !== undefined) job.step = patch.step;
        if (patch.error !== undefined) job.error = patch.error;
        if (patch.output) job.outputs = [...job.outputs, patch.output];
        await saveJob(job);
        return ok({ job });
      }
      case "video": {
        const job = await getJob(String(body.jobId));
        if (!job) return bad(404, "no such job");
        const video: Video = {
          id: randomUUID().slice(0, 8),
          jobId: job.id,
          kind: body.kind === "clip" ? "clip" : "explainer",
          title: String(body.title ?? "Untitled").slice(0, 100),
          description: String(body.description ?? "").slice(0, 4900),
          tags: Array.isArray(body.tags) ? (body.tags as string[]).slice(0, 15) : [],
          blobUrl: String(body.blobUrl),
          thumbUrl: body.thumbUrl ? String(body.thumbUrl) : undefined,
          durationSec: Number(body.durationSec) || undefined,
          createdAt: Date.now(),
          status: "review",
        };
        await saveVideo(video);
        job.outputs = [...job.outputs, { videoId: video.id, url: video.blobUrl, title: video.title }];
        await saveJob(job);
        const settings = await getSettings();
        return ok({ video, autoPublish: settings.autoPublish });
      }
      case "autopublish": {
        const video = await getVideo(String(body.videoId));
        if (!video || video.youtube) return ok({ skipped: true });
        const settings = await getSettings();
        if (!settings.autoPublish) return ok({ skipped: true });
        const done = await publishYouTube(video, "schedule");
        return ok({ youtube: done.youtube });
      }
      case "tick": {
        const vids = await listVideos(30);
        let checked = 0;
        for (const v of vids) {
          if (v.instagram?.state === "processing") {
            await checkInstagram(v);
            checked++;
          }
        }
        return ok({ checked });
      }
      case "enqueue": {
        const job = await enqueueScript(String(body.scriptId), String(body.topic ?? "Script"), String(body.script ?? ""));
        return ok({ job });
      }
      case "slot":
        return ok({ publishAt: await reserveSlot(await getSettings()) });
      case "youtube-token":
        return ok(await youtubeAccessToken());
      case "ideas": {
        const ideas = (body.ideas as Array<{ title: string; angle: string; source: string; url: string }>) ?? [];
        const added = await addIdeas(ideas);
        await touchWorker({ note: `ideas +${added}`, ideasAt: Date.now() });
        return ok({ added });
      }
      default:
        return bad(404, "unknown action");
    }
  } catch (e) {
    return bad(500, e instanceof Error ? e.message : "error");
  }
}
