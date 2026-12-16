"use client"

import { useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

type FieldErrors = Record<string, string>

export function SubmissionForm({ endpoint }: { endpoint: "/api/contact" | "/api/waitlist" }) {
  const contact = endpoint === "/api/contact"
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle")
  const [error, setError] = useState("")
  const [fields, setFields] = useState<FieldErrors>({})
  const busy = useRef(false)
  const submission = useRef<string | null>(null)

  function fieldProps(name: string) {
    return {
      id: name, name, "aria-invalid": Boolean(fields[name]),
      "aria-describedby": fields[name] ? name + "-error" : undefined,
    }
  }
  function hint(name: string) {
    return fields[name] ? <p id={name + "-error"} className="text-sm text-destructive">{fields[name]}</p> : null
  }
  function showErrors(form: HTMLFormElement, errors: FieldErrors, summary: string) {
    setFields(errors)
    setError(summary)
    setStatus("error")
    const field = form.elements.namedItem(Object.keys(errors)[0])
    if (field instanceof HTMLElement) requestAnimationFrame(() => field.focus())
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || status === "sent") return
    const form = event.currentTarget
    const errors: FieldErrors = {}
    for (const element of Array.from(form.elements)) {
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        if (!element.validity.valid) errors[element.name] = element.validationMessage
      }
    }
    if (Object.keys(errors).length) {
      showErrors(form, errors, "Check the highlighted fields and try again.")
      return
    }
    const values = Object.fromEntries(new FormData(form).entries())
    busy.current = true
    setStatus("sending")
    setError("")
    setFields({})
    try {
      // Reuse the ID after an ambiguous network failure until the visitor edits the form.
      submission.current ??= crypto.randomUUID()
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(contact ? { ...values, submissionId: submission.current } : { ...values, source: "waitlist" }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || body.success !== true) {
        const message = response.status === 429 ? "Too many attempts. Wait a minute and try again." :
          response.status === 404 ? "This form is currently unavailable." :
          response.status === 422 ? "Check the highlighted fields and try again." :
          "We could not confirm receipt. Please try again."
        showErrors(form, response.status === 422 ? body.fields ?? {} : {}, message)
        return
      }
      form.reset()
      submission.current = null
      setStatus("sent")
    } catch {
      showErrors(form, {}, "We could not confirm receipt. Check your connection and try again.")
    } finally {
      busy.current = false
    }
  }

  const pending = status === "sending"
  return (
    <form className="mt-8 space-y-4" noValidate aria-busy={pending} onSubmit={onSubmit} onChange={() => {
      submission.current = null
      if (status === "sent") setStatus("idle")
    }}>
      <fieldset className="min-w-0 space-y-4" disabled={pending}>
        <legend className="sr-only">{contact ? "Contact details" : "Waitlist details"}</legend>
        <div className="space-y-2">
          <label htmlFor="name" className="text-sm font-medium">Name{contact ? "" : " (optional)"}</label>
          <Input {...fieldProps("name")} required={contact} autoComplete="name" maxLength={120} />
          {hint("name")}
        </div>
        <div className="space-y-2">
          <label htmlFor="email" className="text-sm font-medium">Email</label>
          <Input {...fieldProps("email")} type="email" autoComplete="email" required maxLength={320} />
          {hint("email")}
        </div>
        {contact && (
          <div className="space-y-2">
            <label htmlFor="message" className="text-sm font-medium">Message</label>
            <Textarea {...fieldProps("message")} required minLength={10} maxLength={5000} rows={6} />
            {hint("message")}
          </div>
        )}
        <Button type="submit" disabled={pending || status === "sent"}>
          {pending ? "Submitting…" : contact ? "Send" : "Join waitlist"}
        </Button>
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {status === "sent" && (
        <p role="status" className="text-sm text-green-800 dark:text-green-300">
          {contact ? "Message received." : "You’re on the list."}
        </p>
      )}
    </form>
  )
}
