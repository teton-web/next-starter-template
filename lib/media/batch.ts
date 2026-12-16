import { z } from "zod"

export const BATCH_LIMIT = 50
const id = z.string().min(1).max(128)
const unique = (items: string[]) => new Set(items).size === items.length

export const batchSchema = z.object({
  stage: z.enum(["preview", "apply"]),
  action: z.enum(["archive", "restore", "export"]),
  query: z.string().max(1024),
  ids: z.array(id).min(1).max(BATCH_LIMIT).refine(unique, "Select each file only once."),
  filenames: z.boolean().default(false),
  reviewed: z.array(z.object({ id, version: z.string().max(64) })).max(BATCH_LIMIT).optional(),
}).strict().refine(value => value.stage === "preview" || !!value.reviewed?.length, "Review the selection again.")

export type MediaAction = z.infer<typeof batchSchema>["action"]

export type BatchRow = {
  id: string
  filename: string | null
  version: string
  reason: string | null
}

export type BatchResult = {
  rows: BatchRow[]
  affected: number
  excluded: number
  csv?: string
}

export function exclusion(action: MediaAction, file: {
  matches: boolean; archivedAt: Date | null; usageCount: number; version: string
} | undefined, reviewed?: Map<string, string>, id?: string) {
  if (!file) return "No longer available"
  if (!file.matches) return "Outside current filters"
  if (action === "archive" && file.archivedAt) return "Already archived"
  if (action === "archive" && file.usageCount > 0) return "Still in use"
  if (action === "restore" && !file.archivedAt) return "Already active"
  if (reviewed && reviewed.get(id || "") !== file.version) return "Changed since review"
  return null
}

function cell(value: unknown) {
  const raw = String(value ?? "")
  const safe = /^(?:[\t\r\n]|[\s\u200b-\u200f\ufeff]*[=+\-@＝＋－＠])/.test(raw) ? "'" + raw : raw
  return '"' + safe.replaceAll('"', '""') + '"'
}

type InventoryRow = {
  id: string; filename: string; kind: string; sizeBytes: number | null; width: number | null; height: number | null
  altText: string | null; archivedAt: Date | null; createdAt: Date; usageCount: number
}

export function inventoryCsv(rows: InventoryRow[], filenames: boolean) {
  const header = ["id", ...(filenames ? ["filename"] : []), "kind", "bytes", "width", "height", "alt_provided", "uses", "state", "created_utc"]
  const data = rows.map(row => [
    row.id, ...(filenames ? [row.filename] : []), row.kind, row.sizeBytes, row.width, row.height,
    row.altText?.trim() ? "yes" : "no", row.usageCount, row.archivedAt ? "archived" : "active", row.createdAt.toISOString(),
  ])
  return "\uFEFF" + [header, ...data].map(record => record.map(cell).join(",")).join("\r\n") + "\r\n"
}
