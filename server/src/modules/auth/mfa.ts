import crypto from "node:crypto";
import { generateSecret, generateURI, verify } from "otplib";
import { env } from "../../config/env.js";
import { AppError } from "../../errors/AppError.js";

const key = () => crypto.createHash("sha256").update(env.mfaEncryptionKey).digest();

export function encryptMfaSecret(secret: string): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptMfaSecret(value: Buffer): string {
  if (value.length < 28) throw new AppError(500, "Invalid MFA secret storage");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), value.subarray(0, 12));
  decipher.setAuthTag(value.subarray(12, 28));
  return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString("utf8");
}

export function newMfaEnrollment(email: string) {
  const secret = generateSecret();
  return {
    secret,
    uri: generateURI({ issuer: "Premisely", label: email, secret }),
  };
}

export async function verifyMfaToken(secret: string, token: string): Promise<boolean> {
  const result = await verify({ secret, token });
  return result.valid;
}
