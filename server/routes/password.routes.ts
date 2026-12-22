import type { Express, Request, Response } from "express";
import { hashPassword } from "../auth";
import { storage } from "../storage";
import { sendPasswordResetEmail } from "../lib/email";
import { db } from "../db";
import { passwordResetTokens, type User } from "@shared/schema";
import { NO_PASSWORD } from "../lib/safe-user";
import { eq, and, gte, isNull, sql } from "drizzle-orm";
import crypto from "crypto";
import { createRateLimitMiddleware } from "../lib/rate-limiter";

/** At most this many reset emails per account per hour, so nobody can flood someone's inbox. */
const MAX_RESET_EMAILS_PER_HOUR = 5;

/** Email someone a link to choose a new password. False when it didn't go out. */
export async function sendResetLink(user: User): Promise<boolean> {
    const recent = await db
        .select({ id: passwordResetTokens.id })
        .from(passwordResetTokens)
        .where(and(eq(passwordResetTokens.userId, user.id), gte(passwordResetTokens.createdAt, new Date(Date.now() - 60 * 60 * 1000))));
    if (recent.length >= MAX_RESET_EMAILS_PER_HOUR) {
        console.warn(`[password] reset email cap reached for user ${user.id}`);
        return false;
    }
    const token = crypto.randomBytes(32).toString("hex");
    await db.insert(passwordResetTokens).values({ userId: user.id, token, expiresAt: new Date(Date.now() + 60 * 60 * 1000) }); // 1 hour
    const sent = await sendPasswordResetEmail({ to: user.email, firstName: user.firstName, token });
    return sent.ok;
}

export function registerPasswordRoutes(app: Express) {
    // ── Forgot password ──
    app.post("/api/password/forgot", createRateLimitMiddleware("passwordReset"), async (req: Request, res: Response) => {
        try {
            const { email } = req.body;
            if (!email) {
                return res.status(400).json({ message: "Email is required" });
            }

            // Always return 200 to avoid leaking account existence
            res.json({ message: "If an account with that email exists, we've sent a reset link." });

            // Look the account up afterwards, so the reply takes just as long whether it exists or not
            storage
                .getUserByEmail(String(email).trim().toLowerCase())
                .then((user) => (user?.isActive && user.password !== NO_PASSWORD ? sendResetLink(user) : undefined))
                .catch((err) => console.error("[password/forgot] background error:", err));
        } catch (error) {
            console.error("Forgot password error:", error);
            res.status(500).json({ message: "Something went wrong" });
        }
    });

    // ── Reset password ──
    app.post("/api/password/reset", async (req: Request, res: Response) => {
        try {
            const { token, newPassword } = req.body;
            if (!token || !newPassword) {
                return res.status(400).json({ message: "Token and new password are required" });
            }

            if (String(newPassword).length < 8) {
                return res.status(400).json({ message: "Use at least 8 characters" });
            }

            // Find valid token (unused + unexpired)
            const [resetToken] = await db
                .select()
                .from(passwordResetTokens)
                .where(
                    and(
                        eq(passwordResetTokens.token, token),
                        isNull(passwordResetTokens.usedAt)
                    )
                );

            // Set-up links live in the same table but only work on their own page
            if (!resetToken || resetToken.token.startsWith("s-")) {
                return res.status(400).json({ message: "Invalid or expired reset link" });
            }

            if (new Date() > resetToken.expiresAt) {
                return res.status(400).json({ message: "Reset link has expired. Please request a new one." });
            }

            // Hash new password
            const hashedPassword = await hashPassword(newPassword);

            // Update user password
            await storage.updateUserPassword(resetToken.userId, hashedPassword);

            // Mark token as used
            await db
                .update(passwordResetTokens)
                .set({ usedAt: new Date() })
                .where(eq(passwordResetTokens.id, resetToken.id));

            // Sign the account out everywhere: whoever had the old password loses their session too
            try {
                await db.execute(sql`DELETE FROM user_sessions WHERE (sess->>'userId')::int = ${resetToken.userId}`);
            } catch (sessionError) {
                console.error("[password/reset] could not clear sessions:", sessionError);
            }

            // Staff sign in on their organisation's page; admins on the main sign-in page
            const user = await storage.getUser(resetToken.userId);
            let signInPath = "/login";
            if (user && user.role !== "admin" && user.organizationId) {
                const org = await storage.getOrganization(user.organizationId);
                if (org?.slug) signInPath = `/org/${org.slug}`;
            }

            console.log(`Password reset successful for user ${resetToken.userId}`);
            res.json({ message: "Password has been reset successfully. You can now log in.", signInPath });
        } catch (error) {
            console.error("Reset password error:", error);
            res.status(500).json({ message: "Failed to reset password" });
        }
    });
}
