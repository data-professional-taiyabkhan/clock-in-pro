import bcrypt from "bcryptjs";
import { storage } from "./storage";
import type { Express, Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import type { User } from "@shared/schema";
import { pool } from "./db";

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

async function comparePasswords(supplied: string, stored: string): Promise<boolean> {
  return bcrypt.compare(supplied, stored);
}

/**
 * Start a signed-in session. Always a new one, so a session id someone planted earlier is worthless.
 * `before` is who they were signed in as when they went to look round the demo, so leaving it takes them back.
 */
export function signIn(req: Request, userId: number, before?: number): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      (req.session as any).userId = userId;
      if (before) (req.session as any).before = before;
      req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

export function setupAuth(app: Express) {
  const secret = process.env.SESSION_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not set");
  const PgStore = connectPgSimple(session);

  app.use(session({
    store: new PgStore({
      pool: pool,                    // Use the existing DB pool
      tableName: "user_sessions",    // Table name for sessions
      createTableIfMissing: true,    // Auto-create table on first run
      pruneSessionInterval: 60 * 60 * 6, // Every 6 hours: each run wakes the database, and it is billed by the hour
    }),
    secret: secret || "local-development-only",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days — persistent like social media apps
      sameSite: "lax",
    },
  }));

  // Authentication middleware — load user from session
  app.use((req: any, res, next) => {
    if (req.session?.userId) {
      storage.getUser(req.session.userId).then(user => {
        // Someone whose account has been stopped is signed out everywhere, straight away
        req.user = user?.isActive ? user : undefined;
        // The first visit of a day starts the 30 days again, so people who use it stay signed in
        const today = new Date().toISOString().slice(0, 10);
        if (req.user && req.session.seen !== today) req.session.seen = today;
        next();
      }).catch(() => next());
    } else {
      next();
    }
  });
}

// Middleware to require authentication
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ message: "Authentication required" });
  }
  next();
}

// Middleware to require admin role
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
}

export { hashPassword, comparePasswords };