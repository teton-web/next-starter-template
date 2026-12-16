import { and, eq, like, or, sql } from "drizzle-orm"
import { verifications } from "@/lib/db/schema"

export const RESET_PASSWORD_IDENTIFIER_LIKE = "reset-password:%"

export function resetPasswordVerificationsForUser(userId: string) {
  return and(
    eq(verifications.value, userId),
    like(verifications.identifier, RESET_PASSWORD_IDENTIFIER_LIKE),
  )
}

export async function deleteResetPasswordVerificationsForUser(
  tx: {
    delete: (table: typeof verifications) => {
      where: (condition: ReturnType<typeof resetPasswordVerificationsForUser>) => unknown
    }
  },
  userId: string,
  email?: string,
) {
  const recovery = resetPasswordVerificationsForUser(userId)
  // Only the magic-link namespace uses this JSON value shape.
  const magic = email ? sql`case when ${verifications.identifier} like 'magic-link:%'
    then lower(${verifications.value}::jsonb ->> 'email') = ${email.toLowerCase()} else false end` : undefined
  await tx.delete(verifications).where(magic ? or(recovery, magic) : recovery)
}
