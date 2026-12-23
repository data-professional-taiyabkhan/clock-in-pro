/**
 * Deletes what we no longer need, once a day. The privacy notice promises these limits, so change both together.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { clearDemos } from "../lib/demo";

export const KEEP = {
  /** Each try at clocking in: where, when, which phone, and whether it worked. */
  checksMonths: 12,
  /** A face nobody has clocked in with for this long. */
  unusedFaceMonths: 12,
  /** Emailed codes, along with the details typed into a sign-up that was never finished. */
  codesDays: 7,
  /** Used or expired set-up and password links. */
  linksDays: 30,
};

export async function tidyUp() {
  const count = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rowCount ?? 0;

  const checks = await count(sql`delete from attendance_verification_logs where created_at < now() - make_interval(months => ${KEEP.checksMonths})`);
  const codes = await count(sql`delete from email_codes where created_at < now() - make_interval(days => ${KEEP.codesDays})`);
  const links = await count(sql`delete from password_reset_tokens where expires_at < now() - make_interval(days => ${KEEP.linksDays})`);

  // Faces from the first version of the check can't be used any more. The rest go once they've been idle for a year.
  const faces: { rows: { id: number }[] } = await db.execute(sql`
    update users u set face_embedding = null, face_image_url = null, updated_at = now()
    where (u.face_embedding is not null or u.face_image_url is not null)
      and (
        coalesce(u.face_embedding ->> 'v', '') <> '2'
        or (
          (u.face_embedding ->> 'createdAt')::timestamptz < now() - make_interval(months => ${KEEP.unusedFaceMonths})
          and not exists (
            select 1 from attendance_records a
            where a.user_id = u.id and a.check_in_method = 'face' and a.clock_in_time > now() - make_interval(months => ${KEEP.unusedFaceMonths})
          )
        )
      )
    returning u.id`);
  for (const { id } of faces.rows) {
    await db.execute(sql`update employee_consents set revoked_at = now() where user_id = ${id} and consent_type = 'face_biometric' and revoked_at is null`);
  }

  const demos = await clearDemos();
  if (checks || codes || links || faces.rows.length || demos) console.log(`[tidy-up] deleted ${checks} old checks, ${codes} codes, ${links} links, ${faces.rows.length} faces, ${demos} demos`);
  return { checks, codes, links, faces: faces.rows.length };
}

export function startTidyUpJob(): void {
  const run = () => tidyUp().catch((error) => console.error("[tidy-up] failed:", error));
  setTimeout(run, 60_000);
  setInterval(run, 24 * 60 * 60 * 1000);
}
