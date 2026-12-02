import { createPublicKey, randomUUID, verify } from "node:crypto";
import { getRedis } from "@/lib/analytics/server";
import { WORKER_PUBLIC_KEY } from "./worker-key";

export type Settings = {
  paused: boolean;
  autoPublish: boolean;
  autoPerDay: number;
  slots: string[];
  voice: string;
  clipCredit: string;
};

export const DEFAULT_SETTINGS: Settings = {
  paused: false,
  autoPublish: false,
  autoPerDay: 0,
  slots: ["11:30", "19:30"],
  voice: "am_michael",
  clipCredit: "",
};

export type Secrets = {
  anthropicKey?: string;
  pexelsKey?: string;
  ytClientId?: string;
  ytClientSecret?: string;
  ytRefreshToken?: string;
  ytChannel?: string;
  igAppId?: string;
  igAppSecret?: string;
  igToken?: string;
  igUserId?: string;
  igUsername?: string;
  igTokenAt?: number;
};

export type Output = { videoId: string; url: string; title: string; publishAt?: string };

export type Job = {
  id: string;
  type: "explainer" | "clips";
  status: "queued" | "working" | "done" | "failed" | "cancelled";
  step?: string;
  createdAt: number;
  updatedAt: number;
  input: Record<string, string | number | boolean>;
  outputs: Output[];
  error?: string;
  attempts: number;
  auto?: boolean;
};

export type Idea = {
  id: string;
  title: string;
  angle: string;
  source: string;
  url: string;
  createdAt: number;
  status: "new" | "used" | "skipped";
};

const K = {
  settings: "studio:settings",
  secrets: "studio:secrets",
  job: (id: string) => `studio:job:${id}`,
  jobs: "studio:jobs",
  queue: "studio:queue",
  ideas: "studio:ideas",
  worker: "studio:worker",
  slots: "studio:slots",
  oauth: (s: string) => `studio:oauth:${s}`,
};

function redis() {
  const r = getRedis();
  if (!r) throw new Error("Storage is not connected");
  return r;
}

export async function getSettings(): Promise<Settings> {
  const s = await redis().get<Partial<Settings>>(K.settings);
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>) {
  const next = { ...(await getSettings()), ...patch };
  await redis().set(K.settings, next);
  return next;
}

export async function getSecrets(): Promise<Secrets> {
  return (await redis().get<Secrets>(K.secrets)) ?? {};
}

export async function saveSecrets(patch: Secrets) {
  const cur = await getSecrets();
  const next: Record<string, unknown> = { ...cur };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v === "") delete next[k];
    else next[k] = typeof v === "string" ? v.trim() : v;
  }
  await redis().set(K.secrets, next);
  return next as Secrets;
}

export async function createJob(type: Job["type"], input: Job["input"], auto = false) {
  const now = Date.now();
  const job: Job = { id: randomUUID().slice(0, 8), type, status: "queued", createdAt: now, updatedAt: now, input, outputs: [], attempts: 0, auto };
  const r = redis();
  await r.set(K.job(job.id), job);
  await r.zadd(K.jobs, { score: now, member: job.id });
  await r.lpush(K.queue, job.id);
  return job;
}

export async function getJob(id: string) {
  return redis().get<Job>(K.job(id));
}

export async function saveJob(job: Job) {
  job.updatedAt = Date.now();
  await redis().set(K.job(job.id), job);
  return job;
}

export async function listJobs(limit = 40): Promise<Job[]> {
  const r = redis();
  const ids = (await r.zrange<string[]>(K.jobs, 0, limit - 1, { rev: true })) ?? [];
  if (!ids.length) return [];
  const jobs = await r.mget<(Job | null)[]>(...ids.map(K.job));
  return jobs.filter((j): j is Job => Boolean(j));
}

export async function requeue(job: Job) {
  job.status = "queued";
  job.error = undefined;
  job.step = undefined;
  await saveJob(job);
  await redis().lpush(K.queue, job.id);
}

export async function deleteJob(id: string) {
  const r = redis();
  await r.del(K.job(id));
  await r.zrem(K.jobs, id);
  await r.lrem(K.queue, 0, id);
}

export async function claimJob(): Promise<Job | null> {
  const r = redis();
  for (let i = 0; i < 20; i++) {
    const id = await r.rpop<string>(K.queue);
    if (!id) return null;
    const job = await getJob(id);
    if (!job || job.status !== "queued") continue;
    job.status = "working";
    job.attempts += 1;
    job.step = "Starting";
    return saveJob(job);
  }
  return null;
}

export async function queueLength() {
  return (await redis().llen(K.queue)) ?? 0;
}

export async function getIdeas(): Promise<Idea[]> {
  return (await redis().get<Idea[]>(K.ideas)) ?? [];
}

export async function saveIdeas(ideas: Idea[]) {
  await redis().set(K.ideas, ideas.slice(0, 60));
}

export async function addIdeas(fresh: Array<Omit<Idea, "id" | "createdAt" | "status">>) {
  const cur = await getIdeas();
  const seen = new Set(cur.map((i) => i.url || i.title));
  const add = fresh
    .filter((i) => !seen.has(i.url || i.title))
    .map((i) => ({ ...i, id: randomUUID().slice(0, 8), createdAt: Date.now(), status: "new" as const }));
  await saveIdeas([...add, ...cur]);
  return add.length;
}

export async function getWorkerState() {
  return (await redis().get<{ lastSeen: number; note?: string; ideasAt?: number }>(K.worker)) ?? null;
}

export async function touchWorker(patch: { note?: string; ideasAt?: number }) {
  const cur = (await getWorkerState()) ?? { lastSeen: 0 };
  await redis().set(K.worker, { ...cur, ...patch, lastSeen: Date.now() });
}

const istSlot = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+05:30`);

export async function reserveSlot(settings: Settings) {
  const r = redis();
  const used = new Set((await r.smembers(K.slots)) ?? []);
  const earliest = Date.now() + 20 * 60_000;
  const slots = settings.slots.length ? settings.slots : DEFAULT_SETTINGS.slots;
  for (let d = 0; d < 60; d++) {
    const day = new Date(Date.now() + d * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    for (const s of [...slots].sort()) {
      const at = istSlot(day, s);
      const iso = at.toISOString();
      if (at.getTime() >= earliest && !used.has(iso)) {
        await r.sadd(K.slots, iso);
        return iso;
      }
    }
  }
  return new Date(earliest).toISOString();
}

export async function autoCreateFromIdeas(settings: Settings) {
  if (settings.paused || settings.autoPerDay <= 0) return 0;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const jobs = await listJobs(60);
  const madeToday = jobs.filter(
    (j) => j.auto && new Date(j.createdAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === today,
  ).length;
  let need = settings.autoPerDay - madeToday;
  if (need <= 0) return 0;
  const ideas = await getIdeas();
  let made = 0;
  for (const idea of ideas) {
    if (need <= 0) break;
    if (idea.status !== "new") continue;
    await createJob("explainer", { topic: idea.title, angle: idea.angle, sourceUrl: idea.url, source: idea.source }, true);
    idea.status = "used";
    need--;
    made++;
  }
  if (made) await saveIdeas(ideas);
  return made;
}

export async function newOauthState() {
  const state = randomUUID();
  await redis().set(K.oauth(state), 1, { ex: 600 });
  return state;
}

export async function consumeOauthState(state: string) {
  return Boolean(await redis().getdel(K.oauth(state)));
}

const publicKey = createPublicKey(WORKER_PUBLIC_KEY);

export function verifyWorker(req: Request, body: string) {
  const ts = req.headers.get("x-worker-ts");
  const sig = req.headers.get("x-worker-sig");
  if (!ts || !sig || Math.abs(Date.now() - Number(ts)) > 5 * 60_000) return false;
  const path = new URL(req.url).pathname;
  try {
    return verify(null, Buffer.from(`${ts}.${path}.${body}`), publicKey, Buffer.from(sig, "base64"));
  } catch {
    return false;
  }
}

export async function youtubeAccessToken() {
  const s = await getSecrets();
  if (!s.ytClientId || !s.ytClientSecret || !s.ytRefreshToken) throw new Error("YouTube is not connected");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: s.ytClientId,
      client_secret: s.ytClientSecret,
      refresh_token: s.ytRefreshToken,
      grant_type: "refresh_token",
    }),
  });
  const json = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (!json.access_token) throw new Error(`Token refresh failed: ${json.error ?? res.status}`);
  return { accessToken: json.access_token, expiresIn: json.expires_in ?? 3600 };
}

export type Video = {
  id: string;
  jobId: string;
  kind: "explainer" | "clip";
  title: string;
  description: string;
  tags: string[];
  blobUrl: string;
  thumbUrl?: string;
  durationSec?: number;
  createdAt: number;
  status: "review" | "published" | "discarded";
  youtube?: { videoId: string; url: string; publishAt?: string; at: number };
  instagram?: { containerId?: string; mediaId?: string; permalink?: string; state: "processing" | "published" | "failed"; at: number; error?: string };
  stats?: { yt?: { views: number; likes: number; comments: number }; ig?: { views: number; likes: number; comments: number; shares: number }; at: number };
  error?: string;
};

const VK = { video: (id: string) => `studio:video:${id}`, videos: "studio:videos" };

export async function saveVideo(v: Video) {
  const r = redis();
  await r.set(VK.video(v.id), v);
  await r.zadd(VK.videos, { score: v.createdAt, member: v.id });
  return v;
}

export async function getVideo(id: string) {
  return redis().get<Video>(VK.video(id));
}

export async function listVideos(limit = 40): Promise<Video[]> {
  const r = redis();
  const ids = (await r.zrange<string[]>(VK.videos, 0, limit - 1, { rev: true })) ?? [];
  if (!ids.length) return [];
  const vids = await r.mget<(Video | null)[]>(...ids.map(VK.video));
  return vids.filter((v): v is Video => Boolean(v));
}

export async function removeVideo(id: string) {
  const r = redis();
  await r.del(VK.video(id));
  await r.zrem(VK.videos, id);
}

export async function newScriptIds(ids: string[]) {
  if (!ids.length) return [];
  const r = redis();
  const flags = await Promise.all(ids.map((id) => r.sismember("studio:scripted", id)));
  return ids.filter((_, i) => !flags[i]);
}

export async function enqueueScript(id: string, topic: string, script: string) {
  const r = redis();
  const added = await r.sadd("studio:scripted", id);
  if (!added) return null;
  return createJob("explainer", { topic: topic.slice(0, 300), script, by: "claude" });
}
