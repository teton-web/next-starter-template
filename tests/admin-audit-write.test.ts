process.env.DATABASE_URL ??= "postgresql://ci:ci@localhost:5432/ci"
process.env.AUTH_SECRET ??= "ci-placeholder-secret-minimum-32-characters"

import { beforeEach, describe, expect, mock, test } from "bun:test"
import { dbInsert, dbInsertValues, mockedDb, resetSharedDbInsert } from "./helpers/mock-db"

mock.module("@/lib/db", () => ({
  db: mockedDb,
}))

const { writeAuditLog, writeAuditLogSafe } = await import("@/lib/admin/audit")

describe("writeAuditLogSafe", () => {
  beforeEach(() => {
    resetSharedDbInsert()
  })

  test("inserts login rows with actor and action", async () => {
    await writeAuditLog({
      actorUserId: "user-1",
      action: "login",
      entityType: "user",
      entityId: "user-1",
    })
    expect(dbInsert).toHaveBeenCalled()
    expect(dbInsertValues).toHaveBeenCalled()
    const row = dbInsertValues.mock.calls[0]?.[0] as Record<string, unknown>
    expect(row.actorUserId).toBe("user-1")
    expect(row.action).toBe("login")
    expect(row.entityType).toBe("user")
    expect(row.entityId).toBe("user-1")
    expect(row.ipAddress).toBeUndefined()
    expect(row.userAgent).toBeUndefined()
    expect(row.actorKind).toBe("member")
    expect(row.outcome).toBe("success")
  })

  test("swallows insert failures so login can continue", async () => {
    dbInsertValues.mockImplementation(async () => {
      throw new Error("audit_logs unavailable")
    })
    const error = mock(() => undefined)
    const original = console.info
    console.info = error
    try {
      await expect(
        writeAuditLogSafe({
          actorUserId: "user-1",
          action: "login",
          entityType: "user",
          entityId: "user-1",
        }),
      ).resolves.toBeUndefined()
    } finally {
      console.info = original
    }
    expect(error).toHaveBeenCalled()
    expect(JSON.stringify(error.mock.calls)).toContain("unavailable")
    expect(JSON.stringify(error.mock.calls)).not.toContain("audit_logs")
  })

  test("writeAuditLog still surfaces insert failures to callers that await it", async () => {
    dbInsertValues.mockImplementation(async () => {
      throw new Error("audit_logs unavailable")
    })
    await expect(
      writeAuditLog({
        actorUserId: "user-1",
        action: "logout",
        entityType: "user",
        entityId: "user-1",
      }),
    ).rejects.toThrow("audit_logs unavailable")
  })
})
