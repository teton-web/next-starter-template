import { expect, test } from "bun:test"
import { contentQuery, mediaQuery, updateListQuery } from "@/lib/admin/list-query"
import { batchSchema, exclusion, inventoryCsv } from "@/lib/media/batch"

test("typed filter defaults, clamping and search resets", () => {
  const filter = mediaQuery(new URLSearchParams("offset=999999999999999&sort=unknown&usage=all&limit=2.8"))
  expect(filter).toMatchObject({ limit: 2, offset: 2147483647, sort: "recent", kind: "all", archive: "active" })
  expect(contentQuery(new URLSearchParams("status=scheduled&sort=title&limit=75"))).toMatchObject({ status: "scheduled", sort: "title", limit: 50 })
  expect(updateListQuery("offset=24&usage=used", { q: "blue & gray" })).toBe("usage=used&q=blue+%26+gray")
  expect(updateListQuery("offset=24", { offset: 0 })).toBe("")
})

test("batch request needs a bounded unique selection and an explicit review before applying", () => {
  const base = { ids: ["one"], stage: "preview", query: "", action: "archive" }
  expect(batchSchema.safeParse(base).success).toBeTrue()
  for (const patch of [{ ids: [] }, { ids: ["one", "one"] }, { stage: "apply" }, { action: "delete" },
    { ids: Array.from({ length: 51 }, (_, n) => String(n)) }]) {
    expect(batchSchema.safeParse({ ...base, ...patch }).success).toBeFalse()
  }
  const row = { matches: true, archivedAt: null, usageCount: 0, version: "2" }
  expect(exclusion("archive", row, new Map([["one", "1"]]), "one")).toContain("Changed")
  expect(exclusion("archive", { ...row, usageCount: 1 })).toContain("use")
  expect(exclusion("restore", { ...row, archivedAt: new Date() })).toBeNull()
})

test("spreadsheet output quotes every cell, preserves Unicode and excludes private fields by default", () => {
  const base = { id: "example", filename: 'résumé, "new"\n写真.jpg', sizeBytes: 42, kind: "image",
    altText: "Unpublished caption", createdAt: new Date(0), archivedAt: null, width: 3, height: 5, usageCount: 0,
    storageKey: "private-path", uploadedByUserId: "user-id" }
  expect(inventoryCsv([base], false)).not.toMatch(/filename|résumé|Unpublished|private-path|user-id/)
  expect(inventoryCsv([base], true)).toContain('"résumé, ""new""\n写真.jpg"')
  for (const formula of ["=2", " +3", "\t5", "\r5", "\n5", "-7", "@a", "＝5", "\u200b+4"]) {
    const csv = inventoryCsv([{ ...base, filename: formula }], true)
    expect(csv).toContain('"\'' + formula + '"')
  }
})
