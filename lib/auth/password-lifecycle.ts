import { and, eq, gt, isNull, sql } from "drizzle-orm"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { db } from "@/lib/db"
import { accounts, sessions, users, verifications } from "@/lib/db/schema"
import { deleteResetPasswordVerificationsForUser } from "./reset-password-verifications"

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
export const newPasswordSchema = z.string().min(8).refine((password) => Buffer.byteLength(password) <= 72,
  "Choose a password of at most 72 bytes.")

async function activeUser(tx: Transaction, userId: string) {
  const [user] = await tx.select({ id: users.id, email: users.email }).from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt))).for("update")
  return user
}

async function finish(tx: Transaction, user: { id: string; email: string }) {
  await tx.update(users).set({ mustChangePassword: false, updatedAt: new Date() }).where(eq(users.id, user.id))
  await tx.delete(sessions).where(eq(sessions.userId, user.id))
  await deleteResetPasswordVerificationsForUser(tx, user.id, user.email)
}

export async function changeCredential(userId: string, current: string, replacement: string) {
  const [account] = await db.select({ id: accounts.id, password: accounts.password }).from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential"))).limit(1)
  if (!account?.password || !await bcrypt.compare(current, account.password)) return false
  const original = account.password
  const password = await bcrypt.hash(replacement, 10)
  return db.transaction(async (tx) => {
    const user = await activeUser(tx, userId)
    if (!user) return false
    const [changed] = await tx.update(accounts).set({ password, updatedAt: new Date() })
      .where(and(eq(accounts.id, account.id), eq(accounts.userId, userId), eq(accounts.password, original)))
      .returning({ id: accounts.id })
    if (!changed) return false
    await finish(tx, user)
    return true
  })
}

export async function completeRecovery(token: string, replacement: string, client: Transaction | typeof db = db) {
  const identifier = `reset-password:${token}`
  const usable = and(eq(verifications.identifier, identifier), gt(verifications.expiresAt, sql`clock_timestamp()`))
  const [pending] = await client.select({ userId: verifications.value, id: verifications.id })
    .from(verifications).where(usable).limit(1)
  if (!pending) return false
  const password = await bcrypt.hash(replacement, 10)
  return client.transaction(async (tx) => {
    const user = await activeUser(tx, pending.userId)
    if (!user) return false
    // Consume only after locking the user. Concurrent actions recheck expiry and ownership here.
    const [consumed] = await tx.delete(verifications)
      .where(and(usable, eq(verifications.value, user.id), eq(verifications.id, pending.id)))
      .returning({ id: verifications.id })
    if (!consumed) return false
    const updated = await tx.update(accounts).set({ password, updatedAt: new Date() })
      .where(and(eq(accounts.userId, user.id), eq(accounts.providerId, "credential")))
      .returning({ id: accounts.id })
    if (!updated.length) {
      await tx.insert(accounts).values({
        id: crypto.randomUUID(), userId: user.id, providerId: "credential", accountId: user.id,
        issuer: "local:credential", password,
      })
    }
    await finish(tx, user)
    return true
  })
}
