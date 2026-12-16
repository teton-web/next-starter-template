import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { mailDeliveries, contactInquiries, waitlistEntries } from "@/lib/db/schema"
import { jsonOk, parseJson, requireCapabilityResponse, requireUserId } from "@/lib/api/helpers"
import { errorResponse, HttpError } from "@/lib/api/http-error"
import { writeAuditLogSafe } from "@/lib/admin/audit"
import { deliveryId } from "@/lib/mail/delivery"
import { notifyContact, notifyWaitlist } from "@/lib/mail/notifications"
import { checkRateLimit, tooManyRequestsResponse } from "@/lib/services/rate-limit"

const schema = z.object({ id: z.uuid(), kind: z.enum(["contact", "waitlist"]) }).strict()

export async function POST(request: Request) {
  try {
    const userId = await requireUserId()
    if (userId instanceof Response) return userId
    const allowed = await requireCapabilityResponse(userId, "admin")
    if (allowed instanceof Response) return allowed
    const input = await parseJson(request, schema)
    if (input instanceof Response) return input
    const limit = await checkRateLimit({ key: `mail-retry:${userId}`, max: 20, windowMs: 60_000 })
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterMs)
    const { id, kind } = input
    const [record] = await db.select({ id: mailDeliveries.id }).from(mailDeliveries)
      .where(eq(mailDeliveries.id, deliveryId(kind, id))).limit(1)
    if (!record) throw new HttpError(404, "No delivery record")
    let state
    if (kind === "contact") {
      const [inquiry] = await db.select().from(contactInquiries).where(eq(contactInquiries.id, id)).limit(1)
      if (!inquiry) throw new HttpError(404, "Inquiry not found")
      state = await notifyContact(inquiry, true)
    } else {
      const [entry] = await db.select().from(waitlistEntries).where(eq(waitlistEntries.id, id)).limit(1)
      if (!entry) throw new HttpError(404, "Entry not found")
      state = await notifyWaitlist(entry, true)
    }
    await writeAuditLogSafe({
      actorUserId: userId, action: "update", entityType: "mail_delivery", entityId: id,
      metadata: { kind, state, operation: "retry" },
      outcome: ["accepted", "delivered"].includes(state) ? "success" :
        ["pending", "sending", "disabled", "suppressed"].includes(state) ? "skipped" : "failed",
    })
    return jsonOk({ state })
  } catch (error) {
    return errorResponse(error)
  }
}
