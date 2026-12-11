import { Router, type Request, type Response, type NextFunction } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { pool } from "./db.js";
import { config } from "./config.js";
import { HttpError } from "./http.js";

const COOKIE = "docchat_session";
const creds = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(8).max(200) });

declare global {
  namespace Express { interface Request { userId?: string } }
}

function setSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: "7d" });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7 * 24 * 3600 * 1000, path: "/" });
}

/** Every route after this has req.userId. All data access must filter by it. */
export function requireUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next(new HttpError(401, "Please log in."));
  try {
    const p = jwt.verify(token, config.jwtSecret) as { sub: string };
    req.userId = p.sub;
    next();
  } catch {
    next(new HttpError(401, "Your session expired. Please log in again."));
  }
}

// Simple in-memory login limiter: 10 tries per email+ip per 15 min.
const tries = new Map<string, { n: number; t: number }>();
function limit(key: string) {
  const now = Date.now();
  const e = tries.get(key);
  if (!e || now - e.t > 15 * 60 * 1000) { tries.set(key, { n: 1, t: now }); return; }
  e.n++;
  if (e.n > 10) throw new HttpError(429, "Too many attempts. Try again in 15 minutes.");
}

export const authRouter = Router();

authRouter.post("/signup", async (req, res) => {
  const parsed = creds.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Enter a valid email and a password of at least 8 characters.");
  const { email, password } = parsed.data;
  const hash = await bcrypt.hash(password, 10);
  const r = await pool.query(
    "INSERT INTO users(email, password_hash) VALUES ($1,$2) ON CONFLICT (email) DO NOTHING RETURNING id",
    [email, hash]);
  if (!r.rowCount) throw new HttpError(409, "An account with this email already exists.");
  setSession(res, r.rows[0].id);
  res.status(201).json({ user: { id: r.rows[0].id, email } });
});

authRouter.post("/login", async (req, res) => {
  const parsed = creds.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Enter a valid email and password.");
  const { email, password } = parsed.data;
  limit(`${email}|${req.ip}`);
  const r = await pool.query("SELECT id, password_hash FROM users WHERE email=$1", [email]);
  const ok = r.rowCount ? await bcrypt.compare(password, r.rows[0].password_hash) : false;
  if (!ok) throw new HttpError(401, "Email or password is wrong.");
  setSession(res, r.rows[0].id);
  res.json({ user: { id: r.rows[0].id, email } });
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE, { path: "/" });
  res.json({ ok: true });
});

authRouter.get("/me", requireUser, async (req, res) => {
  const r = await pool.query("SELECT id, email FROM users WHERE id=$1", [req.userId]);
  if (!r.rowCount) throw new HttpError(401, "Please log in.");
  res.json({ user: r.rows[0] });
});

/** Delete account: cascades to every row the user owns. */
authRouter.delete("/me", requireUser, async (req, res) => {
  await pool.query("DELETE FROM users WHERE id=$1", [req.userId]);
  res.clearCookie(COOKIE, { path: "/" });
  res.json({ ok: true });
});
