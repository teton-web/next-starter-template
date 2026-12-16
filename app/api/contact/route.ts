import { NextRequest } from "next/server"
import { z } from "zod"
import { notifyContact, scheduleNotification } from "@/lib/mail/notifications"
import { deliveryId } from "@/lib/mail/delivery"
import { db } from "@/lib/db"
import { contactInquiries, mailDeliveries } from "@/lib/db/schema"
import { parseJson, jsonOk } from "@/lib/api/helpers"
import { checkRateLimit, clientKey } from "@/lib/services/rate-limit"
import { errorResponse, HttpError } from "@/lib/api/http-error"
import { trackEvent } from "@/lib/analytics"

const schema = z.object({
  submissionId: z.uuid().optional(),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(320),
  message: z.string().trim().min(10).max(5000),
})

export async function POST(request: NextRequest) {
  try {
    const ip = clientKey(request)
    const limited = await checkRateLimit({ key: `contact:ip:${ip}`, max: 5, windowMs: 60_000 })
    if (!limited.allowed) {
      throw new HttpError(429, "Too many contact requests. Please try again later.")
    }

    const parsed = await parseJson(request, schema)
    if (parsed instanceof Response) {
      trackEvent("contact_submit_failed", { error_code: "validation", status: parsed.status })
      return parsed
    }

    const inquiry = {
      id: parsed.submissionId ?? crypto.randomUUID(),
      name: parsed.name,
      email: parsed.email.toLowerCase(),
      message: parsed.message,
    }
    const created = await db.transaction(async (tx) => {
      const rows = await tx.insert(contactInquiries).values({ ...inquiry, ipAddress: ip })
        .onConflictDoNothing({ target: contactInquiries.id }).returning({ id: contactInquiries.id })
      if (!rows?.length) return false
      await tx.insert(mailDeliveries).values({ id: deliveryId("contact", inquiry.id), kind: "contact" })
      return true
    })
    if (created) {
      await scheduleNotification(() => notifyContact(inquiry))
      trackEvent("contact_submit")
    }
    return jsonOk({ success: true })
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500
    const error_code =
      status === 429 ? "rate_limited" : status === 400 || status === 422 ? "validation" : "internal"
    trackEvent("contact_submit_failed", { error_code, status })
    return errorResponse(error)
  }
}
