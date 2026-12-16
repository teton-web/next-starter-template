import { Resend } from "resend"
import { z } from "zod"
import { mailSettings, preview } from "@/lib/deployment"
import { operation } from "@/lib/operations"
import { acceptMailEvent } from "./ledger"

const eventShape = z.object({
  type: z.enum(["email.delivered", "email.bounced", "email.complained"]),
  data: z.object({ email_id: z.string().min(1).max(160) }),
})

export async function handleDeliveryEvent(request: Request, persist = acceptMailEvent) {
  const log = operation("webhook")
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim()
  const settings = mailSettings()
  if (!secret || !settings || preview() || process.env.FEATURE_EMAIL_EVENTS === "0") {
    return Response.json({ error: "Not found" }, { status: 404 })
  }
  const id = request.headers.get("svix-id") ?? ""
  let event: unknown
  try {
    if (!id || id.length > 160) throw new Error()
    event = new Resend(settings.apiKey).webhooks.verify({
      payload: await request.text(),
      headers: {
        id,
        timestamp: request.headers.get("svix-timestamp") ?? "",
        signature: request.headers.get("svix-signature") ?? "",
      },
      webhookSecret: secret,
    })
  } catch {
    log.finish("failed", "invalid")
    return Response.json({ error: "Invalid event" }, { status: 400 })
  }
  const parsed = eventShape.safeParse(event)
  if (!parsed.success) return Response.json({ received: true, ignored: true })
  const { type, data } = parsed.data
  try {
    await persist(id, data.email_id, type === "email.delivered" ? "delivered" :
      type === "email.bounced" ? "bounced" : "complained")
    log.finish("ok")
    return Response.json({ received: true })
  } catch {
    const correlationId = log.finish("failed", "unavailable")
    return Response.json({ error: "Retry later", correlationId }, { status: 503 })
  }
}
