import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "./env";

/*
 * Social login tokens are stored encrypted: "v1:" + base64(iv[12] | ciphertext | tag[16]),
 * AES-256-GCM with the SHA-256 of TOKEN_ENCRYPTION_KEY. The worker (token_crypto.py) reads and
 * writes the same format. A database leak alone doesn't give anyone posting rights.
 */
const key = () => createHash("sha256").update(env.TOKEN_ENCRYPTION_KEY).digest();

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return "v1:" + Buffer.concat([iv, ct, cipher.getAuthTag()]).toString("base64");
}

export function decryptToken(stored: string): string {
  if (!stored.startsWith("v1:")) throw new Error("Unknown token format");
  const raw = Buffer.from(stored.slice(3), "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(raw.length - 16));
  return Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]).toString("utf8");
}
