import assert from "node:assert/strict"
import { fixtureConnection } from "./fixture"
import { deliver } from "@/lib/mail/delivery"
import { acceptMailEvent } from "@/lib/mail/ledger"
import type { Transport } from "@/lib/mail/transport"

async function main() {
  const client = await fixtureConnection()
  try {
    const message = { to: "visitor@example.com", subject: "Sample private subject", text: "Sample private text." }
    const wait = { kind: "waitlist" as const, source: crypto.randomUUID(), message }
    let sent = 0
    const keys = new Set<string>()
    const transport: Transport = async (_, key) => {
      keys.add(key)
      sent++
      return { data: { id: "provider-one" } }
    }
    const contact = { ...wait, kind: "contact" as const }
    const link = { ...wait, kind: "welcome" as const, source: "synthetic-link", expiresAt: new Date(Date.now() + 5000) }
    for (const input of [wait, contact, link]) assert.equal(await deliver(input, transport), "disabled")
    assert.equal(sent, 0)
    process.env.RESEND_API_KEY = "synthetic"
    process.env.EMAIL_FROM = "mail@example.com"
    const parallel = await Promise.all(Array.from({ length: 4 }, () => deliver({ ...wait, retry: true }, transport)))
    assert(parallel.includes("accepted"))
    assert.equal(sent, 1)
    assert.equal(await deliver({ ...wait, retry: true }, transport), "accepted")
    assert.equal(sent, 1)
    assert.equal(await acceptMailEvent("one", "provider-one", "bounced"), true)
    assert.equal(await acceptMailEvent("one", "provider-one", "bounced"), false)
    await acceptMailEvent("two", "provider-one", "delivered")
    await acceptMailEvent("three", "provider-one", "complained")
    assert.equal(await deliver({ ...wait, retry: true }, transport), "complained")
    assert.equal(await deliver({ ...wait, source: crypto.randomUUID() }, transport), "suppressed")
    assert.equal(sent, 1)
    await acceptMailEvent("four", "provider-two", "delivered")
    assert.equal(await deliver({ ...contact, retry: true }, async () => ({ error: { statusCode: 400 } })), "permanent")
    assert.equal(await deliver({ ...contact, retry: true }, async () => ({ data: { id: "provider-two" } })), "accepted")
    assert.equal(await deliver({ ...contact, retry: true }, transport), "delivered")
    assert.equal(await deliver({ ...link, source: "expired", expiresAt: new Date(0) }, transport), "expired")
    assert.equal(await deliver({ ...link, retry: true }, transport), "disabled")
    keys.clear()
    sent = 0
    const offline: Transport = async (_, key) => {
      keys.add(key)
      sent++
      throw new Error("Simulated outage")
    }
    const retry = { ...contact, source: crypto.randomUUID(), retry: true }
    for (const expected of ["transient", "transient", "exhausted", "exhausted"]) {
      assert.equal(await deliver(retry, offline), expected)
    }
    assert.equal(sent, 6)
    assert.equal(keys.size, 1)
    const ledger = await client.query("select * from mail_deliveries")
    const events = await client.query("select * from mail_events")
    assert.equal(events.rowCount, 4)
    assert.doesNotMatch(JSON.stringify([ledger.rows, events.rows]), /example.com|Sample private|synthetic-link/)
    console.log("Mail acceptance, concurrent retries, event ordering, redaction and suppression passed.")
  } finally {
    await client.end()
  }
}

void main()
