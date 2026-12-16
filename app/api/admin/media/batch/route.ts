import { createHmac } from "node:crypto"
import { and, eq, inArray, isNull } from "drizzle-orm"
import { db } from "@/lib/db"
import { mediaAssets, users } from "@/lib/db/schema"
import { HttpError, errorResponse } from "@/lib/api/http-error"
import { jsonOk, requireCapabilityResponse, requireUserId, parseJson } from "@/lib/api/helpers"
import { hasCapability, sanitizeCapabilities } from "@/lib/auth/capabilities-pure"
import { writeAuditLog } from "@/lib/admin/audit"
import { mediaQuery } from "@/lib/admin/list-query"
import { mediaScope, usageCount } from "@/lib/media/library"
import { batchSchema, exclusion, inventoryCsv, type BatchResult } from "@/lib/media/batch"

export async function POST(request: Request) {
  try {
    const actor = await requireUserId()
    if (actor instanceof Response) return actor
    const allowed = await requireCapabilityResponse(actor, "admin")
    if (allowed instanceof Response) return allowed
    const input = await parseJson(request, batchSchema)
    if (input instanceof Response) return input
    const scope = mediaScope(mediaQuery(new URLSearchParams(input.query)))
    const applying = input.stage === "apply"
    const result: BatchResult = await db.transaction(async tx => {
      const [member] = await tx.select({ capabilities: users.capabilities }).from(users)
        .where(and(eq(users.id, actor), isNull(users.deletedAt))).limit(1).for("share")
      if (!member || !hasCapability(sanitizeCapabilities(member.capabilities), "admin")) throw new HttpError(403, "Forbidden")
      const selected = inArray(mediaAssets.id, input.ids)
      if (applying) {
        await tx.select({ id: mediaAssets.id }).from(mediaAssets).where(selected).orderBy(mediaAssets.id).for("update")
      }
      const files = await tx.select({
        id: mediaAssets.id, filename: mediaAssets.filename, kind: mediaAssets.kind, sizeBytes: mediaAssets.sizeBytes,
        width: mediaAssets.width, height: mediaAssets.height, createdAt: mediaAssets.createdAt, altText: mediaAssets.altText,
        archivedAt: mediaAssets.archivedAt, updatedAt: mediaAssets.updatedAt, usageCount, matches: scope,
      }).from(mediaAssets).where(selected).orderBy(mediaAssets.id)
      // Bind each eligible revision to the reviewed selection, account, action,
      // filters and export columns. A changed scope requires a new preview.
      const reviewScope = ["media-review", actor, input.action, input.ids, input.query, input.filenames]
      const lookup = new Map(files.map(file => {
        const version = createHmac("sha256", process.env.AUTH_SECRET!)
          .update(JSON.stringify([...reviewScope, file.id, file.updatedAt, file.usageCount]))
          .digest("hex")
        return [file.id, { ...file, matches: Boolean(file.matches), version }]
      }))
      const reviewed = applying ? new Map(input.reviewed?.map(row => [row.id, row.version])) : undefined
      const rows = input.ids.map(id => {
        const file = lookup.get(id)
        const reason = exclusion(input.action, file, reviewed, id)
        return { id, filename: file?.filename ?? null, version: reason ? "" : file?.version ?? "", reason }
      })
      const eligible = rows.filter(row => !row.reason).map(row => row.id)
      const counts = { affected: eligible.length, excluded: rows.length - eligible.length }
      if (!applying) return { rows, ...counts }

      if (eligible.length && input.action !== "export") {
        const now = new Date()
        await tx.update(mediaAssets).set({
          archivedAt: input.action === "archive" ? now : null, updatedAt: now,
        }).where(inArray(mediaAssets.id, eligible))
      }
      const csv = input.action === "export" && eligible.length ?
        inventoryCsv(files.filter(file => eligible.includes(file.id)), input.filenames) : undefined
      await writeAuditLog({
        actorUserId: actor, action: "update", entityType: "media_batch", entityId: crypto.randomUUID(),
        metadata: { operation: input.action, requested: rows.length, ...counts,
          outcome: counts.excluded === 0 ? "success" : counts.affected ? "partial" : "skipped" },
      }, tx)
      return { rows, ...counts, csv }
    })
    const response = jsonOk(result)
    response.headers.set("Cache-Control", "private, no-store")
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
