import { randomBytes } from "node:crypto"
import { and, eq, sql } from "drizzle-orm"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { accounts, sessions, users, verifications } from "@/lib/db/schema"
import { auditClientMeta, writeAuditLog } from "@/lib/admin/audit"
import { HttpError } from "@/lib/api/http-error"
import { sanitizeCapabilities } from "./capabilities-pure"
import { GENERIC_INVITE_ERROR, inviteExistingDecision, WELCOME_EMAIL_ERROR, WELCOME_TOKEN_TTL_MS } from "./admin-users-pure"
import { deleteResetPasswordVerificationsForUser } from "./reset-password-verifications"
import { setPasswordPageUrl } from "./reset-password-url-pure"

type Invite = { email: string; name: string; capabilities: string[]; replacePendingId?: string }
type Send = (input: { user: { email: string; name: string }; url: string }) => Promise<void>

export async function issueInvitation(parsed: Invite, actorUserId: string, request: Request, send?: Send) {
  const email = parsed.email.toLowerCase()
  const token = randomBytes(24).toString("base64url")
  const origin = process.env.AUTH_URL || process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_SITE_URL || ""
  const url = setPasswordPageUrl(origin, token)
  if (!url) throw new HttpError(500, WELCOME_EMAIL_ERROR)
  const password = await bcrypt.hash(randomBytes(32).toString("hex"), 10)

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(users)
      .where(sql`lower(${users.email}) = ${email}`).limit(1).for("update")
    const decision = inviteExistingDecision(existing, parsed.replacePendingId)
    if (decision === "reject_live" || existing?.id === actorUserId) throw new HttpError(400, GENERIC_INVITE_ERROR)
    const id = existing?.id ?? crypto.randomUUID()
    const name = decision === "replace" ? existing.name : parsed.name
    const capabilities = sanitizeCapabilities(decision === "replace" ? existing.capabilities : parsed.capabilities)
    const fields = { name, capabilities, emailVerified: true, mustChangePassword: true, updatedAt: new Date() }
    if (existing) {
      await tx.delete(sessions).where(eq(sessions.userId, id))
      await tx.update(users).set({ ...fields, deletedAt: null }).where(eq(users.id, id))
    } else {
      await tx.insert(users).values({ ...fields, email, id })
    }
    const [credential] = await tx.select({ id: accounts.id }).from(accounts)
      .where(and(eq(accounts.userId, id), eq(accounts.providerId, "credential"))).limit(1)
    if (credential) {
      await tx.update(accounts).set({ password, updatedAt: new Date() }).where(eq(accounts.id, credential.id))
    } else {
      await tx.insert(accounts).values({
        id: crypto.randomUUID(), userId: id, issuer: "local:credential", accountId: id, providerId: "credential", password,
      })
    }
    await deleteResetPasswordVerificationsForUser(tx, id, email)
    await tx.insert(verifications).values({
      id: crypto.randomUUID(), identifier: `reset-password:${token}`, value: id,
      expiresAt: new Date(Date.now() + WELCOME_TOKEN_TTL_MS),
    })
    await writeAuditLog({
      actorUserId, action: "invite", entityType: "user", entityId: id,
      metadata: { operation: decision, capabilities, delivery: send ? "email" : "manual" },
      ...auditClientMeta(request),
    }, tx)
    // Last step before commit. An unaccepted replacement rolls back the previous link and access.
    if (send) {
      try {
        await send({ user: { name, email }, url })
      } catch {
        throw new HttpError(500, WELCOME_EMAIL_ERROR)
      }
    }
    return { id, name, email, capabilities, emailSent: Boolean(send), ...(send ? {} : { setPasswordUrl: url }) }
  })
}
