import { createPublicKey, verify } from "node:crypto";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { WORKER_PUBLIC_KEY } from "@/lib/studio/worker-key";

export const dynamic = "force-dynamic";

const publicKey = createPublicKey(WORKER_PUBLIC_KEY);

function workerSigned(pathname: string, clientPayload: string | null) {
  try {
    const { ts, sig } = JSON.parse(clientPayload ?? "{}") as { ts?: string; sig?: string };
    if (!ts || !sig || Math.abs(Date.now() - Number(ts)) > 10 * 60_000) return false;
    return verify(null, Buffer.from(`${ts}.blob.${pathname}`), publicKey, Buffer.from(sig, "base64"));
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      token: process.env.BLOB_READ_WRITE_TOKEN ?? process.env.DB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!pathname.startsWith("studio/") || !workerSigned(pathname, clientPayload)) throw new Error("Not allowed");
        return {
          allowedContentTypes: ["video/mp4", "image/jpeg", "image/png"],
          maximumSizeInBytes: 300 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {},
    });
    return NextResponse.json(json);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "error" }, { status: 400 });
  }
}
