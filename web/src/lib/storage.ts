import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./env";

/*
 * Video files never pass through the app server in production: the browser uploads
 * parts straight to R2/S3 with signed URLs. In development the "local" driver gives
 * the same API, with signed URLs that point at /api/storage/*.
 */

export type UploadedPart = { partNumber: number; etag: string; size: number };

export interface Storage {
  createMultipart(key: string, contentType: string): Promise<string>;
  partUrl(key: string, uploadId: string, partNumber: number): Promise<string>;
  listParts(key: string, uploadId: string): Promise<UploadedPart[]>;
  completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
  /** Stores a small file the app server already holds (a logo, not a video). */
  putObject(key: string, body: Uint8Array, contentType: string): Promise<void>;
  deleteObject(key: string): Promise<void>;
  /** A time-limited link to read a file. `downloadName` makes browsers save it instead of playing it. */
  readUrl(key: string, opts?: { downloadName?: string }): Promise<string>;
}

/** 8 MiB parts: small enough to retry cheaply on a weak mobile connection. */
export const PART_SIZE = 8 * 1024 * 1024;
const URL_TTL_SECONDS = 60 * 60;

// ---------------------------------------------------------------------------
// Local driver (development)
// ---------------------------------------------------------------------------

export function localRoot(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.STORAGE_LOCAL_DIR);
}

/** Resolves a storage key to a path, refusing anything that escapes the storage root. */
export function localPath(key: string): string {
  if (!/^[A-Za-z0-9._\-/]+$/.test(key) || key.split("/").includes("..")) {
    throw new Error("Invalid storage key");
  }
  const root = localRoot();
  const full = path.resolve(/*turbopackIgnore: true*/ root, key);
  if (!full.startsWith(root + path.sep)) throw new Error("Invalid storage key");
  return full;
}

function partsDir(uploadId: string): string {
  if (!/^[0-9a-f-]{36}$/.test(uploadId)) throw new Error("Invalid upload id");
  return path.join(localRoot(), ".multipart", uploadId);
}

export function signLocal(fields: Record<string, string>): string {
  const payload = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join("&");
  return createHmac("sha256", env.STORAGE_SIGNING_SECRET).update(payload).digest("hex");
}

/** Checks a signed local URL's query string. Returns its fields, or null if invalid or expired. */
export function verifyLocal(params: URLSearchParams): Record<string, string> | null {
  const sig = params.get("sig");
  if (!sig) return null;
  const fields: Record<string, string> = {};
  params.forEach((v, k) => {
    if (k !== "sig") fields[k] = v;
  });
  const expected = Buffer.from(signLocal(fields), "hex");
  const given = Buffer.from(sig, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (Number(fields.exp) < Date.now() / 1000) return null;
  return fields;
}

function signedLocalUrl(route: string, fields: Record<string, string>): string {
  const all = { ...fields, exp: String(Math.floor(Date.now() / 1000) + URL_TTL_SECONDS) };
  const qs = new URLSearchParams({ ...all, sig: signLocal(all) });
  return `${route}?${qs.toString()}`;
}

export async function writeLocalPart(uploadId: string, partNumber: number, body: ReadableStream<Uint8Array>) {
  const dir = partsDir(uploadId);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, String(partNumber));
  const tmp = `${file}.tmp-${randomUUID()}`;
  await pipeline(body as unknown as NodeJS.ReadableStream, createWriteStream(tmp));
  const { rename } = await import("node:fs/promises");
  await rename(tmp, file);
  const { size } = await stat(file);
  return { etag: `"${partNumber}-${size}"`, size };
}

const localStorage: Storage = {
  async createMultipart() {
    const uploadId = randomUUID();
    await mkdir(partsDir(uploadId), { recursive: true });
    return uploadId;
  },
  async partUrl(key, uploadId, partNumber) {
    return signedLocalUrl("/api/storage/part", { key, uploadId, n: String(partNumber) });
  },
  async listParts(_key, uploadId) {
    const dir = partsDir(uploadId);
    const names = await readdir(dir).catch(() => [] as string[]);
    const parts: UploadedPart[] = [];
    for (const name of names) {
      if (!/^\d+$/.test(name)) continue;
      const { size } = await stat(path.join(dir, name));
      parts.push({ partNumber: Number(name), etag: `"${name}-${size}"`, size });
    }
    return parts.sort((a, b) => a.partNumber - b.partNumber);
  },
  async completeMultipart(key, uploadId, parts) {
    const dir = partsDir(uploadId);
    const dest = localPath(key);
    await mkdir(path.dirname(dest), { recursive: true });
    const out = createWriteStream(dest);
    const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
    for (const p of sorted) {
      await pipeline(createReadStream(path.join(dir, String(p.partNumber))), out, { end: false });
    }
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
    await rm(dir, { recursive: true, force: true });
  },
  async abortMultipart(_key, uploadId) {
    await rm(partsDir(uploadId), { recursive: true, force: true });
  },
  async putObject(key, body) {
    const dest = localPath(key);
    await mkdir(path.dirname(dest), { recursive: true });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(dest, body);
  },
  async deleteObject(key) {
    await rm(localPath(key), { force: true });
  },
  async readUrl(key, opts) {
    const fields: Record<string, string> = { key };
    if (opts?.downloadName) fields.dl = opts.downloadName;
    return signedLocalUrl("/api/storage/file", fields);
  },
};

// ---------------------------------------------------------------------------
// S3 driver (Cloudflare R2 in production)
// ---------------------------------------------------------------------------

function s3Storage(): Storage {
  if (!env.S3_BUCKET) throw new Error("S3_BUCKET is required when STORAGE_DRIVER=s3");
  const client = new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    // Otherwise the SDK signs a checksum into every presigned upload URL, computed over an empty body, so the
    // browser's real upload never matches it. Backblaze B2, R2 and others also don't support every checksum.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials:
      env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
        : undefined,
  });
  const Bucket = env.S3_BUCKET;
  return {
    async createMultipart(key, contentType) {
      const res = await client.send(new CreateMultipartUploadCommand({ Bucket, Key: key, ContentType: contentType }));
      if (!res.UploadId) throw new Error("Storage did not return an upload id");
      return res.UploadId;
    },
    partUrl(key, uploadId, partNumber) {
      return getSignedUrl(client, new UploadPartCommand({ Bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }), {
        expiresIn: URL_TTL_SECONDS,
      });
    },
    async listParts(key, uploadId) {
      const parts: UploadedPart[] = [];
      let marker: string | undefined;
      do {
        const res = await client.send(new ListPartsCommand({ Bucket, Key: key, UploadId: uploadId, PartNumberMarker: marker }));
        for (const p of res.Parts ?? []) {
          parts.push({ partNumber: p.PartNumber!, etag: p.ETag!, size: p.Size ?? 0 });
        }
        marker = res.IsTruncated ? res.NextPartNumberMarker : undefined;
      } while (marker);
      return parts;
    },
    async completeMultipart(key, uploadId, parts) {
      await client.send(
        new CompleteMultipartUploadCommand({
          Bucket,
          Key: key,
          UploadId: uploadId,
          MultipartUpload: {
            Parts: [...parts].sort((a, b) => a.partNumber - b.partNumber).map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
          },
        }),
      );
    },
    async abortMultipart(key, uploadId) {
      await client.send(new AbortMultipartUploadCommand({ Bucket, Key: key, UploadId: uploadId }));
    },
    async putObject(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
    },
    async deleteObject(key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
    readUrl(key, opts) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentDisposition: opts?.downloadName ? `attachment; filename="${opts.downloadName}"` : undefined,
        }),
        { expiresIn: URL_TTL_SECONDS },
      );
    },
  };
}

let instance: Storage | undefined;
export function storage(): Storage {
  instance ??= env.STORAGE_DRIVER === "s3" ? s3Storage() : localStorage;
  return instance;
}
