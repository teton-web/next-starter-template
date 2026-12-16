type Operation = "database" | "storage" | "email" | "scheduled_publish" | "api" | "webhook"
type Outcome = "ok" | "failed" | "disabled" | "deferred" | "suppressed"
type Category = "unavailable" | "configuration" | "invalid" | "conflict" | "provider" | "timeout" | "internal"

/** Fixed fields only. Never pass request, provider, SQL or exception data to the logger. */
export function operation(kind: Operation, emit: (line: string) => void = console.info) {
  const correlationId = crypto.randomUUID()
  const started = performance.now()
  function finish(outcome: Outcome, category?: Category) {
    const durationMs = Math.round(performance.now() - started)
    try {
      emit(JSON.stringify({ correlationId, operation: kind, durationMs, outcome, category }))
    } catch {
      // Diagnostics must not change the application response.
    }
    return correlationId
  }
  return { correlationId, finish }
}
