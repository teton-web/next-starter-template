import { after } from "next/server"
import { operation } from "@/lib/operations"
import { deliver } from "./delivery"
import { renderWaitlistJoinedEmail } from "@/emails/render"

export async function notifyContact(input: { id: string; email: string; name: string; message: string }, retry = false) {
  return deliver({
    kind: "contact", source: input.id, retry,
    message: {
      to: process.env.CONTACT_TO_EMAIL || process.env.EMAIL_FROM || "",
      replyTo: input.email,
      subject: "New contact inquiry",
      text: `From ${input.name}\n\n${input.message}`,
    },
  })
}

export async function notifyWaitlist(input: { id: string; email: string; name?: string | null }, retry = false) {
  return deliver({
    kind: "waitlist", source: input.id, retry,
    message: {
      to: input.email,
      subject: "You're on the waitlist",
      html: await renderWaitlistJoinedEmail({ name: input.name }),
    },
  })
}

/** A durable pending row is committed before this task is scheduled. */
export function scheduleNotification(notify: () => Promise<unknown>) {
  const run = async () => {
    const attempt = operation("email")
    try {
      await notify()
    } catch {
      attempt.finish("failed", "internal")
    }
  }
  try {
    after(run)
  } catch {
    // Direct invocations outside a Next request have no after-response queue.
    return run()
  }
}
