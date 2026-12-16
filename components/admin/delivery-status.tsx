"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { DeliveryState } from "@/lib/db/schema"

const labels: Record<DeliveryState, string> = {
  pending: "Pending", disabled: "Email disabled", sending: "Sending", accepted: "Accepted by provider",
  delivered: "Delivered", complained: "Complaint received", bounced: "Bounced", suppressed: "Suppressed",
  transient: "Temporary failure", permanent: "Rejected", expired: "Retry window closed", exhausted: "Retry limit reached",
}

export function DeliveryStatus({ id, kind, initial }: { id: string; kind: "contact" | "waitlist"; initial: DeliveryState | null }) {
  const [status, setStatus] = useState(initial)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  async function retry() {
    if (pending) return
    setPending(true)
    setError("")
    try {
      const response = await fetch("/api/admin/mail/retry", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, kind }),
      })
      if (!response.ok) throw new Error()
      const result = await response.json()
      setStatus(result.state)
      if (result.state === "disabled") setError("Configure mail before retrying.")
      if (result.state === "sending") setError("Already in progress. Refresh in a minute.")
    } catch {
      setError("Could not confirm the result. Refresh before retrying.")
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span role="status">Notification · {status ? labels[status] : "No delivery history"}</span>
      {status && ["pending", "disabled", "transient", "permanent", "sending"].includes(status) && (
        <Button type="button" disabled={pending} variant="outline" size="sm" onClick={retry}>
          {pending ? "Checking…" : "Retry notification"}
        </Button>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  )
}
