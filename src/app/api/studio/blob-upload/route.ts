import { createPublicKey, verify } from "node:crypto";
import { issueSignedToken } from "@vercel/blob";
import { handleUpload, handleUploadPresigned, type HandleUploadBody, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { WORKER_PUBLIC_KEY } from "@/lib/studio/worker-key";

export const dynamic = "force-dynamic";

const publicKey = createPublicKey(WORKER_PUBLIC_KEY);
const TYPES = ["video/mp4", "image/jpeg", "image/png"];
const MAX = 300 * 1024 * 1024;

// Vercel names these after the store's env prefix (BLOB_, DB_, DB1_...), so match by value shape.
function envLike(suffix: string, valuePrefix: string) {
  const hit = Object.entries(process.env).find(([k, v]) => k.endsWith(suffix) && v?.startsWith(valuePrefix));
  return hit?.[1];
}
const rwToken = () => process.env.BLOB_READ_WRITE_TOKEN ?? envLike("_READ_WRITE_TOKEN", "vercel_blob_rw_");
const storeId = () => process.env.BLOB_STORE_ID ?? envLike("_STORE_ID", "store_");

function workerSigned(pathname: string, clientPayload: string | null) {
  try {
    const { ts, sig } = JSON.parse(clientPayload ?? "{}") as { ts?: string; sig?: string };
    if (!ts || !sig || Math.abs(Date.now() - Number(ts)) > 10 * 60_000) return false;
    return verify(null, Buffer.from(`${ts}.blob.${pathname}`), publicKey, Buffer.from(sig, "base64"));
  } catch {
    return false;
  }
}

function guard(pathname: string, clientPayload: string | null) {
  if (!pathname.startsWith("studio/") || !workerSigned(pathname, clientPayload)) throw new Error("Not allowed");
}

export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody | HandleUploadPresignedBody;
  try {
    if (body.type === "blob.generate-presigned-url") {
      const json = await handleUploadPresigned({
        body,
        request,
        // Only verifies upload-completed callbacks, which are never requested here.
        webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY ?? "unused",
        getSignedToken: async (pathname, clientPayload) => {
          guard(pathname, clientPayload);
          const token = await issueSignedToken({
            storeId: storeId(),
            token: storeId() ? undefined : rwToken(),
            pathname,
            operations: ["put"],
            allowedContentTypes: TYPES,
            maximumSizeInBytes: MAX,
          });
          return { token, urlOptions: { allowedContentTypes: TYPES, maximumSizeInBytes: MAX } };
        },
      });
      return NextResponse.json(json);
    }
    const json = await handleUpload({
      body: body as HandleUploadBody,
      request,
      token: rwToken(),
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        guard(pathname, clientPayload);
        return { allowedContentTypes: TYPES, maximumSizeInBytes: MAX, addRandomSuffix: true };
      },
      onUploadCompleted: async () => {},
    });
    return NextResponse.json(json);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "error" }, { status: 400 });
  }
}
