import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { config } from "../config";
import { AppError } from "./AppError";

/** Encrypts secrets that must be stored, such as a school's payment key. */
function key() {
  if (config.paymentKeysSecret.length < 32) {
    throw new AppError("Online payment is not ready on this server: PAYMENT_KEYS_SECRET must be set (32 characters or more).", 503);
  }
  return createHash("sha256").update(config.paymentKeysSecret).digest();
}

export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function openSecret(sealed: string): string {
  const raw = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
