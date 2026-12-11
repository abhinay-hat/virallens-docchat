import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { config } from "./config.js";
import { migrate, pool } from "./db.js";
import { authRouter, requireUser } from "./auth.js";
import { HttpError } from "./http.js";
import { documentsRouter, resumeStuckJobs } from "./documents.js";
import { chatRouter } from "./chat.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.get("/api/health", async (_req, res) => { await pool.query("SELECT 1"); res.json({ ok: true }); });
  app.use("/api/auth", authRouter);
  app.use("/api/documents", requireUser, documentsRouter);
  app.use("/api", requireUser, chatRouter);
  app.use((_req, _res, next) => next(new HttpError(404, "Not found.")));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
    const e = err as { code?: string; type?: string; message?: string };
    if (e?.code === "LIMIT_FILE_SIZE") return res.status(400).json({ error: "File is larger than 20 MB." });
    if (e?.type === "entity.parse.failed") return res.status(400).json({ error: "Bad JSON." });
    if (e?.code === "22P02") return res.status(404).json({ error: "Not found." }); // bad uuid -> not found
    console.error("[api] unhandled:", e?.message);
    res.status(500).json({ error: "Something went wrong on our side. Please try again." });
  });
  return app;
}

if (process.env.NODE_ENV !== "test") {
  await migrate();
  await resumeStuckJobs();
  createApp().listen(config.port, () => console.log(`[api] listening on ${config.port}`));
}
