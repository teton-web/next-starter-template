import { expect, test } from "bun:test"
import { previewDocument, renderSample, samples, sendSample } from "@/emails/preview"
import { dbInsert, dbExecute } from "./helpers/mock-db"

test("synthetic HTML and text proofs have no account or database effects", async () => {
  const html = await previewDocument()
  expect(html.match(/<iframe /g)).toHaveLength(samples.length * 2)
  expect(html.match(/<pre>/g)).toHaveLength(samples.length)
  expect(html).not.toContain("?token=")
  expect(html).toContain("five minutes")
  for (const key of samples) expect((await renderSample(key)).text.length).toBeGreaterThan(20)
  expect(dbInsert).not.toHaveBeenCalled()
  expect(dbExecute).not.toHaveBeenCalled()
})

test("test delivery requires a single explicit selection and destination", async () => {
  const env = { RESEND_API_KEY: "synthetic", EMAIL_FROM: "mail@example.com", EMAIL_TEST_RECIPIENT: "proof@example.com" }
  const sent: unknown[] = []
  const send = async (body: unknown) => { sent.push(body); return { data: { id: "sample" } } }
  for (const args of [[], ["--send"], ["--send-test", "unknown"], ["--send-test", "welcome", "extra"]]) {
    await expect(sendSample(args, env, send)).rejects.toThrow()
  }
  const args = ["--send-test", "welcome"]
  await expect(sendSample(args, { ...env, EMAIL_TEST_RECIPIENT: "" }, send)).rejects.toThrow()
  await expect(sendSample(args, { ...env, VERCEL_ENV: "preview" }, send)).rejects.toThrow()
  expect(sent).toHaveLength(0)
  await sendSample(args, env, send)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ to: "proof@example.com", subject: "[TEST] welcome preview", text: expect.stringContaining("[TEST]") })
})
