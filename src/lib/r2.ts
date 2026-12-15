import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

function client() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accountId || !accessKeyId || !secretAccessKey || !process.env.R2_BUCKET) {
    return null;
  }
  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
}

export function r2Configured(): boolean {
  return Boolean(process.env.R2_BUCKET && process.env.R2_PUBLIC_URL && client());
}

export async function uploadPublicObject(key: string, body: Buffer, contentType: string): Promise<string> {
  const s3 = client();
  const bucket = process.env.R2_BUCKET;
  const publicUrl = process.env.R2_PUBLIC_URL?.replace(/\/$/, "");
  if (!s3 || !bucket || !publicUrl) {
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
  return `${publicUrl}/${key}`;
}

export async function deletePublicObject(key: string): Promise<void> {
  const s3 = client();
  const bucket = process.env.R2_BUCKET;
  if (!s3 || !bucket) return;
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export function keyFromPublicUrl(url: string): string | null {
  const base = process.env.R2_PUBLIC_URL?.replace(/\/$/, "");
  if (!base || !url.startsWith(`${base}/`)) return null;
  return url.slice(base.length + 1);
}
