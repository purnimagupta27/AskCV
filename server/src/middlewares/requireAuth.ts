import type { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import type { createAuth } from "../config/auth.js";

export function requireAuth(
  auth: ReturnType<typeof createAuth>
): RequestHandler {
  return async (req, res, next) => {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });

      if (!session) {
        res.status(401).json({ message: "Please sign in first" });
        return;
      }

      res.locals.auth = session;
      next();
    } catch (error) {
      next(error);
    }
  };
}