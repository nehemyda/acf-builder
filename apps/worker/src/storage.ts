import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const BUCKET = process.env.S3_BUCKET ?? "acfb-assets";

function need(name: string) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

export const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: true,
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
  credentials: { accessKeyId: need("S3_ACCESS_KEY"), secretAccessKey: need("S3_SECRET_KEY") },
});

let ready: Promise<void> | undefined;
function ensureBucket() {
  ready ??= s3
    .send(new HeadBucketCommand({ Bucket: BUCKET }))
    .then(() => undefined)
    .catch(() => s3.send(new CreateBucketCommand({ Bucket: BUCKET })).then(() => undefined));
  return ready;
}

export async function putObject(key: string, body: Uint8Array, contentType: string) {
  await ensureBucket();
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType }));
}

export async function getObjectBytes(key: string): Promise<Uint8Array> {
  await ensureBucket();
  const res = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  if (!res.Body) throw new Error(`Missing object ${key}`);
  return res.Body.transformToByteArray();
}
