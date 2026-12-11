import type { Request, Response } from "express";
import type { AuthLocals } from "../types/auth.js";

export function getMe(_req: Request, res: Response<unknown, AuthLocals>): void {
  const user = res.locals.auth.user;

  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
    },
  });
}
