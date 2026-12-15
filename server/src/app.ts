import { toNodeHandler } from "better-auth/node";
import express, { type Express } from "express";
import { createUserRouter } from "./routes/user.routes.js";
import { createInterviewRouter } from "./routes/interview.routes.js";
import type { Auth } from "./types/auth.js";

export function createApp(auth: Auth, clientOrigin: string): Express {
  const app = express();

  // Allow browser requests from the frontend's origin, including preflight requests.
  app.use((req, res, next) => {
    if (req.headers.origin === clientOrigin) {
      res.setHeader("Access-Control-Allow-Origin", clientOrigin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }

    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Better Auth must receive the request before Express parses its body.
  app.all("/api/auth/*splat", toNodeHandler(auth));
  app.use(express.json());
  app.use("/api", createUserRouter(auth));
  app.use("/api/interview", createInterviewRouter(auth));

  return app;
}
