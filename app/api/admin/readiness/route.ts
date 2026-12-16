import { requireCapabilityResponse, requireUserId } from "@/lib/api/helpers"
import { errorResponse } from "@/lib/api/http-error"
import { loadFlagStatuses } from "@/lib/flags/list"
import { readiness } from "@/lib/readiness"
import { operation } from "@/lib/operations"

export async function GET() {
  try {
    const userId = await requireUserId()
    if (userId instanceof Response) return userId
    const allowed = await requireCapabilityResponse(userId, "admin")
    if (allowed instanceof Response) return allowed
    const check = operation("database")
    try {
      const result = readiness(process.env, await loadFlagStatuses())
      check.finish("ok")
      return Response.json({ ...result, database: "reachable", providers: "configuration only" }, {
        headers: { "Cache-Control": "private, no-store" },
      })
    } catch {
      return Response.json({ ok: false, correlationId: check.finish("failed", "unavailable") }, { status: 503 })
    }
  } catch (error) {
    return errorResponse(error)
  }
}
