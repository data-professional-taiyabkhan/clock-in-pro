/**
 * Email one-time codes: signup email verification and admin sign-in codes.
 *
 * - The browser only holds an opaque challenge token; the 6-digit code itself is never stored,
 *   only an HMAC of it keyed with SESSION_SECRET.
 * - Codes expire after CODE_TTL_MINUTES, lock after MAX_CODE_ATTEMPTS wrong guesses,
 *   and can be consumed exactly once (atomic update), even under parallel requests.
 * - "Resend" issues a fresh code on the same challenge, throttled by RESEND_COOLDOWN_SECONDS
 *   and capped at MAX_CODE_SENDS per challenge.
 */
import crypto from "crypto";
import { and, eq, gte, isNull } from "drizzle-orm";
import { db } from "../db";
import { emailCodes, type EmailCode } from "@shared/schema";

export type EmailCodePurpose = "signup" | "login";

export const CODE_TTL_MINUTES = 10;
export const MAX_CODE_ATTEMPTS = 5;
export const RESEND_COOLDOWN_SECONDS = 30;
export const MAX_CODE_SENDS = 5;

const codeSecret = () => process.env.SESSION_SECRET || "clock-in-pro-dev-code-secret";

function hashCode(code: string): string {
  return crypto.createHmac("sha256", codeSecret()).update(code).digest("hex");
}

/** Uniformly random 6-digit code, 000000–999999. */
export function generateCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** "taiyab.khan@gmail.com" → "ta•••••••@gmail.com" */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}•••••@${domain}`;
}

export async function createEmailCode(input: {
  purpose: EmailCodePurpose;
  email: string;
  userId?: number | null;
  payload?: unknown;
}): Promise<{ row: EmailCode; code: string }> {
  const code = generateCode();
  const token = crypto.randomBytes(24).toString("hex");
  const [row] = await db
    .insert(emailCodes)
    .values({
      token,
      purpose: input.purpose,
      email: input.email,
      userId: input.userId ?? null,
      codeHash: hashCode(code),
      payload: (input.payload ?? null) as any,
      expiresAt: new Date(Date.now() + CODE_TTL_MINUTES * 60_000),
    })
    .returning();
  return { row, code };
}

/**
 * How many challenges of this purpose were opened for this address recently.
 * Caps how many code emails one address can be sent (stops someone flooding a stranger's inbox).
 */
export async function countRecentCodes(email: string, purpose: EmailCodePurpose, withinMinutes: number): Promise<number> {
  const since = new Date(Date.now() - withinMinutes * 60_000);
  const rows = await db
    .select({ id: emailCodes.id })
    .from(emailCodes)
    .where(and(eq(emailCodes.email, email), eq(emailCodes.purpose, purpose), gte(emailCodes.createdAt, since)));
  return rows.length;
}

export type CodeCheck = { ok: true; row: EmailCode } | { ok: false; status: number; message: string };

async function findOpenChallenge(token: string, purpose?: EmailCodePurpose): Promise<CodeCheck> {
  const [row] = await db.select().from(emailCodes).where(eq(emailCodes.token, token));
  if (!row || (purpose && row.purpose !== purpose)) {
    return { ok: false, status: 400, message: "This verification has expired. Please start again." };
  }
  if (row.consumedAt) {
    return { ok: false, status: 400, message: "This code has already been used. Please start again." };
  }
  return { ok: true, row };
}

/** Check a code. On success the challenge is consumed and can never be used again. */
export async function verifyEmailCode(token: string, code: string, purpose: EmailCodePurpose): Promise<CodeCheck> {
  const found = await findOpenChallenge(token, purpose);
  if (!found.ok) return found;
  const row = found.row;

  if (row.attempts >= MAX_CODE_ATTEMPTS) {
    return { ok: false, status: 429, message: "Too many incorrect attempts. Request a new code." };
  }
  if (row.expiresAt.getTime() < Date.now()) {
    return { ok: false, status: 400, message: "This code has expired. Request a new one." };
  }

  const expected = Buffer.from(row.codeHash, "hex");
  const supplied = Buffer.from(hashCode(code), "hex");
  const matches = expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);

  if (!matches) {
    const attempts = row.attempts + 1;
    await db.update(emailCodes).set({ attempts }).where(eq(emailCodes.id, row.id));
    const left = MAX_CODE_ATTEMPTS - attempts;
    return left > 0
      ? { ok: false, status: 400, message: `That code isn't right. ${left} attempt${left === 1 ? "" : "s"} left.` }
      : { ok: false, status: 429, message: "Too many incorrect attempts. Request a new code." };
  }

  const [consumed] = await db
    .update(emailCodes)
    .set({ consumedAt: new Date() })
    .where(and(eq(emailCodes.id, row.id), isNull(emailCodes.consumedAt)))
    .returning();
  if (!consumed) return { ok: false, status: 400, message: "This code has already been used. Please start again." };
  return { ok: true, row: consumed };
}

export type RotateResult =
  | { ok: true; row: EmailCode; code: string }
  | { ok: false; status: number; message: string; retryAfter?: number };

/** Issue a fresh code on an existing challenge (the "Resend code" button). */
export async function rotateEmailCode(token: string): Promise<RotateResult> {
  const found = await findOpenChallenge(token);
  if (!found.ok) return found;
  const row = found.row;

  const sinceLastMs = Date.now() - (row.lastSentAt?.getTime() ?? 0);
  if (sinceLastMs < RESEND_COOLDOWN_SECONDS * 1000) {
    const retryAfter = Math.ceil((RESEND_COOLDOWN_SECONDS * 1000 - sinceLastMs) / 1000);
    return { ok: false, status: 429, message: `Please wait ${retryAfter}s before asking for another code.`, retryAfter };
  }
  if (row.sendCount >= MAX_CODE_SENDS) {
    return { ok: false, status: 429, message: "Too many codes requested. Please start again in a few minutes." };
  }

  const code = generateCode();
  const [updated] = await db
    .update(emailCodes)
    .set({
      codeHash: hashCode(code),
      attempts: 0,
      sendCount: row.sendCount + 1,
      lastSentAt: new Date(),
      expiresAt: new Date(Date.now() + CODE_TTL_MINUTES * 60_000),
    })
    .where(and(eq(emailCodes.id, row.id), isNull(emailCodes.consumedAt)))
    .returning();
  if (!updated) return { ok: false, status: 400, message: "This verification has expired. Please start again." };
  return { ok: true, row: updated, code };
}

/** Local development convenience: codes are printed to the server console. Never in production. */
export function logCodeForDevelopment(purpose: EmailCodePurpose, email: string, code: string) {
  if (process.env.NODE_ENV !== "production") {
    console.log(`[dev] ${purpose} code for ${email}: ${code}`);
  }
}
