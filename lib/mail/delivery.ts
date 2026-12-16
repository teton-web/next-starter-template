import { siteIdentity } from "@/lib/site-identity"
import { createHash, createHmac } from "node:crypto"
import { mailSettings } from "@/lib/deployment"
import { operation } from "@/lib/operations"
import type { DeliveryState, MailKind } from "@/lib/db/schema"
import { finishDelivery, reserveDelivery } from "./ledger"
import { resendTransport, transmit, type Message, type Transport } from "./transport"

type Delivery = {
  kind: MailKind
  source: string
  message: Message
  expiresAt?: Date
  retry?: boolean
}

export function deliveryId(kind: MailKind, source: string) {
  // Submission IDs are opaque UUIDs. Never store a sign-in or recovery URL.
  const key = kind === "contact" || kind === "waitlist" ? source : createHash("sha256").update(source).digest("hex")
  return `${kind}:${key}`
}

export async function deliver(input: Delivery, transport?: Transport): Promise<DeliveryState> {
  const log = operation("email")
  const { kind, source, message, expiresAt, retry } = input
  const id = deliveryId(kind, source)
  try {
    const config = mailSettings()
    const account = kind !== "contact" && kind !== "waitlist"
    const to = config?.redirect || message.to
    const secret = process.env.MAIL_RECIPIENT_SECRET || process.env.AUTH_SECRET
    const ready = config && to && secret && !(account && config.sandbox)
    const recipientHash = ready ? createHmac("sha256", secret).update(to.trim().toLowerCase()).digest("hex") : null
    const reservation = await reserveDelivery({ id, kind, recipientHash, expiresAt, retry: retry && !account })
    if (!reservation.send || !config) {
      const state = reservation.send ? "disabled" : reservation.state
      log.finish(state === "suppressed" ? "suppressed" : state === "disabled" ? "disabled" : "deferred")
      return state
    }
    const result = await transmit({
      ...message, to, from: config.from,
      replyTo: config.sandbox ? undefined : message.replyTo || process.env.EMAIL_REPLY_TO || siteIdentity().supportEmail || undefined,
    }, id, transport ?? resendTransport(config.apiKey), reservation.validUntil)
    const state = await finishDelivery(id, reservation.round, result)
    if (state === "accepted") log.finish("ok")
    else log.finish("failed", "provider")
    return state
  } catch {
    log.finish("failed", "unavailable")
    return "transient"
  }
}
