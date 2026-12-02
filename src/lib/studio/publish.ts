import { getSecrets, getSettings, reserveSlot, saveSecrets, saveVideo, youtubeAccessToken, type Video } from "./store";

const IG = "https://graph.instagram.com";

function ytTitle(title: string) {
  const t = title.replace(/\s+/g, " ").trim();
  return (t.toLowerCase().includes("#shorts") ? t : `${t} #Shorts`).slice(0, 100);
}

async function ytInit(token: string, meta: object) {
  return fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "video/mp4" },
    body: JSON.stringify(meta),
  });
}

export async function publishYouTube(video: Video, mode: "now" | "schedule") {
  const { accessToken } = await youtubeAccessToken();
  const publishAt = mode === "schedule" ? await reserveSlot(await getSettings()) : undefined;
  const status: Record<string, unknown> = {
    privacyStatus: publishAt ? "private" : "public",
    selfDeclaredMadeForKids: false,
    containsSyntheticMedia: video.kind === "explainer",
  };
  if (publishAt) status.publishAt = publishAt;
  const snippet = { title: ytTitle(video.title), description: video.description.slice(0, 4900), tags: video.tags.slice(0, 15), categoryId: video.kind === "clip" ? "24" : "28" };

  let init = await ytInit(accessToken, { snippet, status });
  if (init.status === 400) {
    delete status.containsSyntheticMedia;
    init = await ytInit(accessToken, { snippet, status });
  }
  const uploadUrl = init.headers.get("location");
  if (!init.ok || !uploadUrl) throw new Error(`YouTube refused the upload: ${init.status} ${(await init.text()).slice(0, 200)}`);

  const file = await fetch(video.blobUrl);
  if (!file.ok) throw new Error("Could not read the video file");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "video/mp4", "Content-Length": String(bytes.byteLength) },
    body: bytes,
  });
  const done = (await put.json()) as { id?: string; error?: { message?: string } };
  if (!done.id) throw new Error(`YouTube upload failed: ${done.error?.message ?? put.status}`);
  video.youtube = { videoId: done.id, url: `https://youtube.com/shorts/${done.id}`, publishAt, at: Date.now() };
  video.status = "published";
  video.error = undefined;
  return saveVideo(video);
}

async function igToken() {
  const s = await getSecrets();
  if (!s.igToken || !s.igUserId) throw new Error("Instagram is not connected");
  if (s.igTokenAt && Date.now() - s.igTokenAt > 20 * 86_400_000) {
    const r = (await (await fetch(`${IG}/refresh_access_token?grant_type=ig_refresh_token&access_token=${s.igToken}`)).json()) as { access_token?: string };
    if (r.access_token) {
      await saveSecrets({ igToken: r.access_token, igTokenAt: Date.now() });
      return { token: r.access_token, userId: s.igUserId };
    }
  }
  return { token: s.igToken, userId: s.igUserId };
}

export async function startInstagram(video: Video) {
  const { token, userId } = await igToken();
  const caption = `${video.title}\n\n${video.description}`.slice(0, 2100);
  const res = (await (
    await fetch(`${IG}/${userId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ media_type: "REELS", video_url: video.blobUrl, caption, share_to_feed: "true", access_token: token }),
    })
  ).json()) as { id?: string; error?: { message?: string } };
  if (!res.id) throw new Error(`Instagram refused the reel: ${res.error?.message ?? "unknown error"}`);
  video.instagram = { containerId: res.id, state: "processing", at: Date.now() };
  return saveVideo(video);
}

export async function checkInstagram(video: Video) {
  const ig = video.instagram;
  if (!ig?.containerId || ig.state !== "processing") return video;
  const { token, userId } = await igToken();
  const st = (await (await fetch(`${IG}/${ig.containerId}?fields=status_code&access_token=${token}`)).json()) as { status_code?: string };
  if (st.status_code === "ERROR" || st.status_code === "EXPIRED") {
    video.instagram = { ...ig, state: "failed", error: `Instagram processing ${st.status_code}` };
    return saveVideo(video);
  }
  if (st.status_code !== "FINISHED") return video;
  const pub = (await (
    await fetch(`${IG}/${userId}/media_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ creation_id: ig.containerId, access_token: token }),
    })
  ).json()) as { id?: string; error?: { message?: string } };
  if (!pub.id) {
    video.instagram = { ...ig, state: "failed", error: pub.error?.message ?? "publish failed" };
    return saveVideo(video);
  }
  const link = (await (await fetch(`${IG}/${pub.id}?fields=permalink&access_token=${token}`)).json()) as { permalink?: string };
  video.instagram = { ...ig, mediaId: pub.id, permalink: link.permalink, state: "published", at: Date.now() };
  video.status = "published";
  return saveVideo(video);
}

export async function exchangeInstagramCode(code: string, redirectUri: string) {
  const s = await getSecrets();
  const short = (await (
    await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: s.igAppId ?? "",
        client_secret: s.igAppSecret ?? "",
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        code,
      }),
    })
  ).json()) as { access_token?: string; user_id?: number | string; error_message?: string };
  if (!short.access_token) throw new Error(short.error_message ?? "Instagram did not return a token");
  const long = (await (
    await fetch(`${IG}/access_token?grant_type=ig_exchange_token&client_secret=${s.igAppSecret}&access_token=${short.access_token}`)
  ).json()) as { access_token?: string };
  const token = long.access_token ?? short.access_token;
  const me = (await (await fetch(`${IG}/me?fields=user_id,username&access_token=${token}`)).json()) as { user_id?: string; username?: string };
  await saveSecrets({ igToken: token, igUserId: String(me.user_id ?? short.user_id ?? ""), igUsername: me.username ?? "", igTokenAt: Date.now() });
  return me.username ?? "connected";
}

export async function refreshStats(videos: Video[]) {
  const stale = videos.filter((v) => v.status === "published" && (!v.stats || Date.now() - v.stats.at > 20 * 60_000));
  if (!stale.length) return videos;
  const secrets = await getSecrets();

  const yt = new Map<string, { views: number; likes: number; comments: number }>();
  const ytIds = stale.map((v) => v.youtube?.videoId).filter((x): x is string => Boolean(x));
  if (ytIds.length && secrets.ytRefreshToken) {
    try {
      const { accessToken } = await youtubeAccessToken();
      const res = (await (
        await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ytIds.slice(0, 50).join(",")}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
      ).json()) as { items?: Array<{ id: string; statistics?: Record<string, string> }> };
      for (const it of res.items ?? []) {
        const s = it.statistics ?? {};
        yt.set(it.id, { views: Number(s.viewCount ?? 0), likes: Number(s.likeCount ?? 0), comments: Number(s.commentCount ?? 0) });
      }
    } catch {}
  }

  for (const v of stale) {
    const next: NonNullable<Video["stats"]> = { ...(v.stats ?? {}), at: Date.now() };
    if (v.youtube && yt.has(v.youtube.videoId)) next.yt = yt.get(v.youtube.videoId);
    if (v.instagram?.mediaId && secrets.igToken) {
      try {
        const r = (await (
          await fetch(`${IG}/${v.instagram.mediaId}/insights?metric=views,likes,comments,shares&access_token=${secrets.igToken}`)
        ).json()) as { data?: Array<{ name: string; values?: Array<{ value: number }>; total_value?: { value: number } }> };
        const get = (n: string) => {
          const m = r.data?.find((d) => d.name === n);
          return Number(m?.total_value?.value ?? m?.values?.[0]?.value ?? 0);
        };
        if (r.data) next.ig = { views: get("views"), likes: get("likes"), comments: get("comments"), shares: get("shares") };
      } catch {}
    }
    v.stats = next;
    await saveVideo(v);
  }
  return videos;
}

export async function approve(video: Video) {
  const s = await getSecrets();
  const done: string[] = [];
  if (!s.ytRefreshToken && !s.igToken) throw new Error("Connect YouTube or Instagram first.");
  if (s.ytRefreshToken && !video.youtube) {
    await publishYouTube(video, "now");
    done.push("YouTube");
  }
  if (s.igToken && !video.instagram) {
    await startInstagram(video);
    done.push("Instagram");
  }
  return done;
}
