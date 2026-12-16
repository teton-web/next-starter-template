import { afterEach, describe, expect, mock, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import "./helpers/mock-db"
import { dailyPublishWindow, localTimeChoices, isDueScheduledPublish, parsePublishAtInput, utcToDatetimeLocalValue } from "@/lib/cms/scheduled-publish-pure"
import { cronPublishResponse } from "@/app/api/cron/publish/route"

const root = join(import.meta.dir, "..")
const read = (file: string) => readFileSync(join(root, file), "utf8")
const secret = "cron-test-secret"

function cronRequest(headers: HeadersInit = {}) {
  return new Request("http://localhost/api/cron/publish", { headers })
}

describe("scheduled publishing", () => {
  test("spring gap cannot silently normalize and a fall fold requires a choice", () => {
    expect(localTimeChoices("2026-03-08T02:30", "America/Denver")).toEqual([])
    expect(localTimeChoices("2026-11-01T01:30", "America/Denver")).toEqual([
      "2026-11-01T07:30:00.000Z", "2026-11-01T08:30:00.000Z",
    ])
  })
  test("handles non-hour offsets, half-hour changes and invalid calendar dates", () => {
    expect(localTimeChoices("2026-05-01T08:30", "Asia/Kathmandu")).toEqual(["2026-05-01T02:45:00.000Z"])
    expect(localTimeChoices("2026-04-05T01:45", "Australia/Lord_Howe")).toEqual([
      "2026-04-04T14:45:00.000Z", "2026-04-04T15:15:00.000Z",
    ])
    expect(localTimeChoices("2026-02-29T12:00", "UTC")).toEqual([])
    expect(localTimeChoices("", "UTC")).toEqual([])
  })
  test("utc instant round trip in local time", () => {
    const date = new Date("2026-06-01T12:30:00.000Z")
    expect(localTimeChoices(utcToDatetimeLocalValue(date))).toContain(date.toISOString())
    expect(utcToDatetimeLocalValue(null)).toBe("")
    expect(utcToDatetimeLocalValue("invalid")).toBe("")
  })
  test("server rejects impossible or zone-free values", () => {
    for (const value of ["2026-02-30T00:00:00Z", "2026-12-01T12:34:00", "invalid"]) {
      expect(() => parsePublishAtInput(value)).toThrow()
    }
    expect(parsePublishAtInput("2027-01-01T00:15:00+01:00")?.toISOString()).toBe("2026-12-31T23:15:00.000Z")
    expect(parsePublishAtInput("")).toBeNull()
    expect(parsePublishAtInput(null)).toBeNull()
    expect(parsePublishAtInput(undefined)).toBeUndefined()
  })
  test("window respects UTC midnight and year boundaries", () => {
    expect(dailyPublishWindow("2026-12-31T23:59:00Z")).toBe("2027-01-01 00:00–00:59 UTC")
    expect(dailyPublishWindow("2026-12-31T00:00:00Z")).toBe("2026-12-31 00:00–00:59 UTC")
  })
  test("worker ignores future, cleared, invalid and already processed schedules", () => {
    const now = new Date("2026-05-01T00:00:00Z")
    const due = (publishAt: unknown, publishedAt: Date | null = null) => isDueScheduledPublish({ publishAt, publishedAt }, now)
    expect(due(now)).toBe(true)
    expect(due(new Date(+now - 60000))).toBe(true)
    expect(due(new Date(+now + 60000))).toBe(false)
    expect(due(now, now)).toBe(false)
    expect(due("bad")).toBe(false)
    expect(due(null)).toBe(false)
  })
})

// The real worker, cron delivery, version locks, failed audit transaction,
// live reads and admin API run against PostgreSQL in e2e/publishing.spec.ts.
describe("GET /api/cron/publish", () => {
  const previousSecret = process.env.CRON_SECRET

  afterEach(() => {
    if (previousSecret === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = previousSecret
  })

  test("flag off returns 404 even with no secret or a wrong secret", async () => {
    process.env.CRON_SECRET = secret
    const run = mock(async () => ({ published: 1, ids: ["x"] }))
    const missing = await cronPublishResponse(cronRequest(), false, run)
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({ error: "Not found" })
    expect(run).not.toHaveBeenCalled()

    const wrong = await cronPublishResponse(
      cronRequest({ authorization: "Bearer other-secret" }),
      false,
      run,
    )
    expect(wrong.status).toBe(404)
    expect(await wrong.json()).toEqual({ error: "Not found" })
    expect(run).not.toHaveBeenCalled()
  })

  test("flag off with a valid secret is still 404 and does not run", async () => {
    process.env.CRON_SECRET = secret
    const run = mock(async () => ({ published: 1, ids: ["x"] }))
    const response = await cronPublishResponse(
      cronRequest({ authorization: `Bearer ${secret}` }),
      false,
      run,
    )
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: "Not found" })
    expect(run).not.toHaveBeenCalled()
  })

  test("missing secret returns 401 when the flag is on", async () => {
    process.env.CRON_SECRET = secret
    const run = mock(async () => ({ published: 1, ids: ["x"] }))
    const response = await cronPublishResponse(cronRequest(), true, run)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: "Unauthorized" })
    expect(run).not.toHaveBeenCalled()
  })

  test("authorized run publishes due rows", async () => {
    process.env.CRON_SECRET = secret
    const run = mock(async () => ({ published: 1, ids: ["entry-1"] }))
    const response = await cronPublishResponse(
      cronRequest({ authorization: `Bearer ${secret}` }),
      true,
      run,
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, published: 1 })
    expect(run).toHaveBeenCalledTimes(1)
  })
})

describe("scheduled publish contracts", () => {
  test("disabled schedule stays out of the editor", () => {
    const edit = read("app/admin/content/[id]/page.tsx")
    expect(edit).toContain("scheduledPublishEnabled &&")
    expect(edit).toContain('type="datetime-local"')
    expect(edit).toContain("localTimeChoices")
  })

  test("proxy does not 404 CMS or scheduled_publish", () => {
    const proxy = read("proxy.ts")
    expect(proxy).not.toContain("scheduled_publish")
    expect(proxy).not.toContain("/api/admin/cms")
    expect(proxy).not.toContain('isEnabled("scheduled_publish")')
    expect(proxy).toContain("isCronApiPath")
  })

  test("vercel.json is Hobby-safe daily cron on /api/cron/publish", () => {
    const parsed = JSON.parse(read("vercel.json")) as {
      crons: Array<{ path: string; schedule: string }>
    }
    expect(parsed.crons).toEqual([{ path: "/api/cron/publish", schedule: "0 0 * * *" }])
    expect(existsSync(join(root, "app/api/cron/publish/route.ts"))).toBe(true)
    expect(existsSync(join(root, "app/api/cron/publish-scheduled/route.ts"))).toBe(false)
  })

  test("migration adds publish_at and an index without renaming published_at", () => {
    const sql = read("drizzle/0009_cms_publish_at.sql")
    expect(sql).toContain('ALTER TABLE "cms_entries" ADD COLUMN "publish_at" timestamp with time zone')
    expect(sql).toContain('CREATE INDEX "idx_cms_entries_publish_at"')
    expect(sql).not.toContain("published_at")
    expect(sql).not.toContain("RENAME")
    expect(read("lib/db/schema/cms-entries.ts")).toContain('publishedAt: timestamp("published_at")')
  })
})
