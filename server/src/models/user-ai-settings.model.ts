import mongoose, { Schema, type Model } from "mongoose";
import type { AIProvider } from "../services/ai-models.js";

export type EncryptedAIKey = { iv: string; tag: string; ciphertext: string };
export type UserAISettingsRecord = {
  userId: string;
  encryptedKeys: Partial<Record<AIProvider, EncryptedAIKey>>;
  defaultProvider?: AIProvider;
  defaultModel?: string;
};

const encryptedKeySchema = new Schema<EncryptedAIKey>({
  iv: { type: String, required: true },
  tag: { type: String, required: true },
  ciphertext: { type: String, required: true },
}, { _id: false });

const userAISettingsSchema = new Schema<UserAISettingsRecord>({
  userId: { type: String, required: true, unique: true, index: true },
  encryptedKeys: {
    type: new Schema({ groq: encryptedKeySchema }, { _id: false }),
    default: {},
    select: false,
  },
  defaultProvider: { type: String, enum: ["groq"] },
  defaultModel: { type: String },
}, { timestamps: true, versionKey: false });

export const UserAISettings = (mongoose.models.UserAISettings as Model<UserAISettingsRecord> | undefined) ??
  mongoose.model<UserAISettingsRecord>("UserAISettings", userAISettingsSchema);
