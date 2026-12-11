import type { createAuth } from "../config/auth.js";

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = Auth["$Infer"]["Session"];

export type AuthLocals = {
  auth: AuthSession;
};
