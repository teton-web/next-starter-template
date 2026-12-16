import { operation } from "@/lib/operations"
import { NextRequest } from "next/server"
import { jsonError, jsonOk } from "@/lib/api/helpers"
import { requireCronSecret } from "@/lib/cron/require-cron-secret"
import { runScheduledPublishWorker } from "@/lib/cms/scheduled-publish"
import { isEnabled } from "@/lib/flags/resolve"

export async function cronPublishResponse(
  request: Request,
  scheduledPublishEnabled: boolean,
  run: typeof runScheduledPublishWorker = runScheduledPublishWorker,
) {
  if (!scheduledPublishEnabled) {
    return jsonError("Not found", 404)
  }

  const authorized = requireCronSecret(request)
  if (authorized instanceof Response) return authorized

  const job = operation("scheduled_publish")
  try {
    const result = await run()
    job.finish("ok")
    return jsonOk({ ok: true, published: result.published })
  } catch {
    job.finish("failed", "unavailable")
    return jsonError("Scheduled publish failed", 500)
  }
}

export async function GET(request: NextRequest) {
  return cronPublishResponse(request, await isEnabled("scheduled_publish"))
}
