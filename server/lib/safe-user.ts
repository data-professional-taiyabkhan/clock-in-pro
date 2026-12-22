import type { User } from "@shared/schema";
import { isFaceTemplate } from "./face/check";

/**
 * Stored instead of a password hash until someone chooses their own password from their set-up link.
 * It can never match a password, so nobody can sign in to the account before then.
 */
export const NO_PASSWORD = "unset";

/** A user without secrets. This is the only shape of a user that may leave the server. */
export function toSafeUser(user: User) {
  const { password, faceEmbedding, faceImageUrl: _faceImageUrl, pinHash: _pinHash, ...rest } = user;
  return {
    ...rest,
    /** Faces saved by the first version of the face check don't count: those people are asked to set up again. */
    faceRegistered: isFaceTemplate(faceEmbedding),
    /** They haven't opened their set-up link yet. */
    setupPending: password === NO_PASSWORD,
  };
}
export type SafeUser = ReturnType<typeof toSafeUser>;
