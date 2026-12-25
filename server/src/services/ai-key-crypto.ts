import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { EncryptedAIKey } from "../models/user-ai-settings.model.js";

function encryptionKey() {
  const value = process.env.AI_API_KEY_ENCRYPTION_SECRET?.trim();
  if (!value || !/^[\da-f]{64}$/i.test(value)) {
    throw new Error("AI_API_KEY_ENCRYPTION_SECRET must be a 64-character hexadecimal secret.");
  }
  return Buffer.from(value, "hex");
}

export function encryptAIKey(value: string): EncryptedAIKey {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return {
    iv: iv.toString("hex"),
    tag: cipher.getAuthTag().toString("hex"),
    ciphertext: ciphertext.toString("hex"),
  };
}

export function decryptAIKey(value: EncryptedAIKey) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(value.iv, "hex"));
  decipher.setAuthTag(Buffer.from(value.tag, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
