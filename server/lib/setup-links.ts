/**
 * The link a new member of staff opens on their phone to set themselves up: they choose a password there,
 * then carry on to the face check or a PIN. Shares a table with password resets; the prefix keeps them apart.
 */
import crypto from "crypto";
import { and, eq, isNull, like } from "drizzle-orm";
import { passwordResetTokens, type Organization, type User } from "@shared/schema";
import { db } from "../db";
import { storage } from "../storage";
import { NO_PASSWORD } from "./safe-user";

const PREFIX = "s-";
export const SETUP_DAYS = 14;

/** A fresh link. Any link sent earlier stops working. */
export async function createSetupLink(userId: number, baseUrl: string): Promise<string> {
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.userId, userId), like(passwordResetTokens.token, `${PREFIX}%`), isNull(passwordResetTokens.usedAt)));
  const token = PREFIX + crypto.randomBytes(20).toString("base64url");
  await db.insert(passwordResetTokens).values({ userId, token, expiresAt: new Date(Date.now() + SETUP_DAYS * 24 * 60 * 60 * 1000) });
  return `${baseUrl}/setup/${token}`;
}

export type SetupLink =
  | { state: "unknown" }
  | { state: "ready" | "done" | "expired"; user: User; org: Organization | undefined };

export async function readSetupLink(token: string): Promise<SetupLink> {
  if (!token.startsWith(PREFIX)) return { state: "unknown" };
  const [row] = await db.select().from(passwordResetTokens).where(eq(passwordResetTokens.token, token));
  const user = row ? await storage.getUser(row.userId) : undefined;
  if (!row || !user || !user.isActive) return { state: "unknown" };
  const org = user.organizationId ? await storage.getOrganization(user.organizationId) : undefined;
  if (user.password !== NO_PASSWORD) return { state: "done", user, org };
  if (row.usedAt || row.expiresAt < new Date()) return { state: "expired", user, org };
  return { state: "ready", user, org };
}

export async function closeSetupLinks(userId: number): Promise<void> {
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.userId, userId), like(passwordResetTokens.token, `${PREFIX}%`), isNull(passwordResetTokens.usedAt)));
}
