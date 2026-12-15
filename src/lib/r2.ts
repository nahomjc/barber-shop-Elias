import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

function envValue(...names: string[]) {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

function accountId() {
  return envValue("R2_ACCOUNT_ID", "ACCOUNT_ID");
}

function accessKeyId() {
  return envValue("R2_ACCESS_KEY_ID", "ACCESS_KEY_ID");
}

function secretAccessKey() {
  return envValue("R2_SECRET_ACCESS_KEY", "SECRET_ACCESS_KEY");
}

function bucketName() {
  return envValue("R2_BUCKET", "BUCKET_NAME");
}

function publicBase() {
  const explicit = envValue("R2_PUBLIC_URL")?.replace(/\/$/, "");
  if (explicit) return explicit;
  const app = envValue("APP_URL", "NEXT_PUBLIC_API_URL")?.replace(/\/$/, "");
  return app ? `${app}/api/media` : undefined;
}

function client() {
  const account = accountId();
  const key = accessKeyId();
  const secret = secretAccessKey();
  if (!account || !key || !secret || !bucketName()) return null;
  return new S3Client({
    region: "auto",
    endpoint: `https://${account}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: key, secretAccessKey: secret },
  });
}

export function r2Configured(): boolean {
  return Boolean(bucketName() && publicBase() && client());
}

export async function uploadPublicObject(key: string, body: Buffer, contentType: string): Promise<string> {
  const s3 = client();
  const bucket = bucketName();
  const base = publicBase();
  if (!s3 || !bucket || !base) {
    throw new Error("Cloudflare R2 is not configured.");
  }
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
  return `${base}/${key}`;
}

export async function getPublicObject(key: string): Promise<{ body: Uint8Array; contentType: string } | null> {
  const s3 = client();
  const bucket = bucketName();
  if (!s3 || !bucket || !isSafeKey(key)) return null;
  try {
    const result = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!result.Body) return null;
    return {
      body: await result.Body.transformToByteArray(),
      contentType: result.ContentType || "application/octet-stream",
    };
  } catch {
    return null;
  }
}

export async function deletePublicObject(key: string): Promise<void> {
  const s3 = client();
  const bucket = bucketName();
  if (!s3 || !bucket || !isSafeKey(key)) return;
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export function keyFromPublicUrl(url: string): string | null {
  const marker = "/api/media/";
  const markerAt = url.indexOf(marker);
  if (markerAt >= 0) {
    const key = url.slice(markerAt + marker.length);
    return isSafeKey(key) ? key : null;
  }
  const base = envValue("R2_PUBLIC_URL")?.replace(/\/$/, "");
  if (!base || !url.startsWith(`${base}/`)) return null;
  const key = url.slice(base.length + 1);
  return isSafeKey(key) ? key : null;
}

function isSafeKey(key: string) {
  return /^[a-zA-Z0-9/_-]+\.(jpg|jpeg|png|webp)$/.test(key) && !key.includes("..");
}
