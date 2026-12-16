import { test, expect } from "bun:test"
import { createHmac, randomBytes } from "node:crypto"
import { transmit } from "@/lib/mail/transport"
import { handleDeliveryEvent } from "@/lib/mail/webhook"
import { strongestEvent } from "@/lib/mail/ledger"

const message = { to: "reader@example.com", from: "support@example.com", subject: "Example", html: "<p>Hello</p>" }
test("delivery retries returned errors and exceptions with an unchanged key and plain text", async () => {
  for (const kind of ["exception", "throttle", "unavailable"]) {
    const keys: string[] = []
    const result = await transmit(message, "stable", async (body, key) => {
      keys.push(key)
      expect(body.text).toContain("Hello")
      if (keys.length === 1) {
        if (kind === "exception") throw new Error("Offline")
        return { error: { statusCode: kind === "throttle" ? 429 : 503 } }
      }
      return { data: { id: "ok" } }
    }, Infinity, async () => {})
    expect(result.state).toBe("accepted")
    expect(keys).toEqual(["stable", "stable"])
  }
})

test("permanent failures and expired account actions do not replay", async () => {
  let calls = 0
  const send = async () => { calls++; return { error: { statusCode: 422 } } }
  expect((await transmit(message, "one", send, Infinity)).state).toBe("permanent")
  expect((await transmit(message, "two", send, 0)).state).toBe("expired")
  expect(calls).toBe(1)
  expect(strongestEvent(["bounced", "delivered"])).toBe("bounced")
  expect(strongestEvent(["complained", "delivered", "bounced"])).toBe("complained")
})

test("webhooks are opt-in and only retain fields from a verified event", async () => {
  const key = randomBytes(32)
  const id = "msg_example"
  const timestamp = String(Math.floor(Date.now() / 1000))
  const payload = JSON.stringify({ type: "email.delivered", data: { email_id: "provider-id", subject: "PRIVATE" } })
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${payload}`).digest("base64")
  const request = (signed: boolean) => new Request("https://example.test/api/email/events", {
    method: "POST", body: payload, headers: {
      "svix-id": id, "svix-timestamp": timestamp, "svix-signature": signed ? "v1," + signature : "",
    },
  })
  delete process.env.RESEND_WEBHOOK_SECRET
  expect((await handleDeliveryEvent(request(false))).status).toBe(404)
  process.env.RESEND_API_KEY = "synthetic"
  process.env.EMAIL_FROM = message.from
  process.env.RESEND_WEBHOOK_SECRET = "whsec_" + key.toString("base64")
  const received: unknown[] = []
  expect((await handleDeliveryEvent(request(false))).status).toBe(400)
  expect((await handleDeliveryEvent(request(true), async (...args) => { received.push(args); return true })).status).toBe(200)
  expect(received).toEqual([[id, "provider-id", "delivered"]])
  expect((await handleDeliveryEvent(request(true), async () => { throw new Error() })).status).toBe(503)
  process.env.FEATURE_EMAIL_EVENTS = "0"
  expect((await handleDeliveryEvent(request(true))).status).toBe(404)
})
