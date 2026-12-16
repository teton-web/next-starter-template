import { toPlainText } from "@react-email/render"
import { z } from "zod"
import { mailSettings, preview } from "@/lib/deployment"
import { resendTransport, transmit, type Transport } from "@/lib/mail/transport"
import { renderResetPasswordEmail, renderSignInEmail, renderVerifyEmail, renderWaitlistJoinedEmail, renderWelcomeEmail } from "./render"

export const samples = ["sign-in", "recovery", "verify", "welcome", "waitlist", "contact"] as const
type Sample = (typeof samples)[number]
const name = "Avery Example With A Long Display Name"
const url = "https://example.com/sample/preview-only/" + "sample-path-".repeat(6)
const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")

export async function renderSample(key: Sample) {
  const actions = {
    "sign-in": () => renderSignInEmail({ url }),
    recovery: () => renderResetPasswordEmail({ url }),
    verify: () => renderVerifyEmail({ url }),
    welcome: () => renderWelcomeEmail({ name, url }),
    waitlist: () => renderWaitlistJoinedEmail({ name }),
    contact: () => Promise.resolve("<p>From " + name + "</p><p>" +
      "I am interested in the upcoming workshop. Please share the dates and accessibility details. ".repeat(5) + "</p>"),
  }
  const html = await actions[key]()
  return { subject: `[TEST] ${key} preview`, html, text: toPlainText(html) }
}

/** Render only. No identity, database or delivery operations. */
export async function previewDocument() {
  const sections = await Promise.all(samples.map(async (key) => {
    const { html, text, subject } = await renderSample(key)
    const frames = ["#f1f5f9", "#111827"].map((color, i) => {
      const body = html.replace(/<body\b[^>]*>/i, (tag) => tag.replace(/background-color:[^;"]+/i, "background-color:" + color))
      return `<iframe title="${key} ${i ? "dark" : "light"} background" sandbox="" style="background:${color}" srcdoc="${escape(body)}"></iframe>`
    })
    return `<section><h2>${escape(subject)}</h2><div>${frames.join("")}</div><pre>${escape(text)}</pre></section>`
  }))
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; frame-src 'self'; img-src data:">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Email proofs</title>
<style>
body{font:16px system-ui;max-width:1340px;margin:auto;padding:24px;color:#1e293b}
div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:16px}
iframe{width:100%;height:640px;border:0;border-radius:10px}
section{margin:36px auto}pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:18px;background:#f1f5f9}
</style><h1>Local email proofs</h1><p>Synthetic content on light and dark backgrounds, followed by plain text.</p>${sections.join("")}</html>`
}

export async function sendSample(args: string[], env: Record<string, string | undefined>, fake?: Transport) {
  const [action, key] = args
  const parsed = z.enum(samples).safeParse(key)
  const to = z.email().safeParse(env.EMAIL_TEST_RECIPIENT)
  const config = mailSettings(env)
  if (args.length !== 2 || action !== "--send-test" || !parsed.success || !config || !to.success || preview(env)) {
    throw new Error("Use --send-test with one sample and configure the test recipient and sender outside preview.")
  }
  const proof = await renderSample(parsed.data)
  const result = await transmit({
    ...proof, text: "[TEST] Synthetic preview\n\n" + proof.text,
    html: proof.html.replace(/<body\b[^>]*>/i, (start) => start + "<p>[TEST] Synthetic preview</p>"),
    to: to.data, from: config.from, replyTo: env.EMAIL_REPLY_TO || undefined,
  }, "test:" + crypto.randomUUID(), fake ?? resendTransport(config.apiKey), Date.now() + 30_000)
  if (result.state !== "accepted") throw new Error("Test message was not accepted.")
}
