import "server-only";
import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { requireEnv } from "./env";

const BUCKET = process.env.S3_BUCKET ?? "acfb-assets";

const g = globalThis as unknown as { __acfbS3?: S3Client; __acfbBucketReady?: Promise<void> };

export const s3 =
  g.__acfbS3 ??
  (g.__acfbS3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: true,
    // S3-compatible servers (SeaweedFS) don't all support the SDK's default
    // checksum trailers; only send checksums when an operation requires them.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: requireEnv("S3_ACCESS_KEY"),
      secretAccessKey: requireEnv("S3_SECRET_KEY"),
    },
  }));

function ensureBucket(): Promise<void> {
  g.__acfbBucketReady ??= (async () => {
    try {
      await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
    } catch {
      await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
    }
  })().catch((e) => {
    g.__acfbBucketReady = undefined;
    throw e;
  });
  return g.__acfbBucketReady;
}

export async function putObject(key: string, body: Uint8Array, contentType: string) {
  await ensureBucket();
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType }));
}

export async function getObject(key: string) {
  await ensureBucket();
  return s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
}
