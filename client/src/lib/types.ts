import type { Location, User } from "@shared/schema";

/** A person, as the server sends them: no password, face or PIN, but whether they have them. */
export type SafeUser = Omit<User, "password" | "faceEmbedding" | "faceImageUrl" | "pinHash"> & {
  faceRegistered: boolean;
  /** They haven't opened their set-up link yet. */
  setupPending: boolean;
};

export type { Location };

export const fullName = (u?: Pick<SafeUser, "firstName" | "lastName"> | null) => (u ? `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() : "");

/** An error's own words, without the "400: " that apiRequest puts in front. */
export const cleanError = (e: unknown) => (e instanceof Error ? e.message.replace(/^\d+:\s*/, "") : String(e));
