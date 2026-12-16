import { Resend } from "resend"
import { toPlainText } from "@react-email/render"

export type Message = { to: string; subject: string; html?: string; text?: string; replyTo?: string }
export type Transport = (message: Message & { from: string; text: string }, key: string) =>
  Promise<{ data?: { id: string } | null; error?: { statusCode?: number | null; name?: string } | null }>

export function resendTransport(apiKey: string): Transport {
  const client = new Resend(apiKey)
  return (message, idempotencyKey) => client.emails.send(message, { idempotencyKey, signal: AbortSignal.timeout(4000) })
}

export type TransportResult = { state: "accepted"; providerId: string } |
  { state: "permanent" | "transient" | "expired"; providerId?: undefined }

function failureType(error: unknown) {
  const status = error && typeof error === "object" && "statusCode" in error ? error.statusCode : null
  if (typeof status !== "number" || status < 400 || status >= 500 || [408, 425, 429].includes(status)) return "transient"
  return "permanent"
}

export async function transmit(message: Message & { from: string }, key: string, send: Transport,
  validUntil: number, delay = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)),
): Promise<TransportResult> {
  const body = { ...message, text: message.text || toPlainText(message.html ?? "") }
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await delay(300)
    if (Date.now() >= validUntil) return { state: "expired" }
    try {
      const { data, error } = await send(body, key)
      if (!error && data?.id) return { state: "accepted", providerId: data.id }
      if (failureType(error) === "permanent") return { state: "permanent" }
    } catch (error) {
      if (failureType(error) === "permanent") return { state: "permanent" }
    }
  }
  return { state: "transient" }
}
