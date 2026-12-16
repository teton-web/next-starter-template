import { sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { operation } from "@/lib/operations"
import { managedMediaKey } from "@/lib/storage/keys"
import type { StorageDriver } from "@/lib/storage/types"

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Writes = {
  put: StorageDriver["put"]
  retire: (...keys: (string | null)[]) => void
}

// Check both columns, archived rows and the editable, public and historical HTML.
// A key can be shared by a derivative, an original or an inline URL.
export async function referencedKeys(keys: string[]) {
  if (!keys.length) return new Set<string>()
  const result = await db.execute(sql`
    with objects as (select unnest(array[${sql.join(keys.map(k => sql`${k}`), sql`, `)}]::text[]) as key)
    select key from objects where
      exists (select 1 from media_assets m where m.storage_key=objects.key or m.thumbnail_key=objects.key)
      or exists (select 1 from cms_entries c where strpos(c.body, objects.key)>0)
      or exists (select 1 from cms_publications p where strpos(p.body, objects.key)>0)
      or exists (select 1 from cms_revisions r where strpos(r.snapshot->>'body', objects.key)>0)
  `)
  return new Set(result.rows.map(row => String(row.key)))
}

async function cleanup(driver: StorageDriver, candidates: Set<string>) {
  const keys = [...candidates].filter(managedMediaKey)
  if (!keys.length) return
  let references: Set<string>
  try {
    references = await referencedKeys(keys)
  } catch {
    operation("storage").finish("deferred", "unavailable")
    return
  }
  for (const key of keys) {
    if (references.has(key)) continue
    const log = operation("storage")
    try {
      await driver.delete(key)
      log.finish("ok")
    } catch {
      log.finish("deferred", "provider")
    }
  }
}

/**
 * Allocate immutable keys. Only acknowledged writes belong to this attempt.
 * A callback failure cannot commit. A failure after callback return might be a
 * lost COMMIT response, so leave both generations for read-only reconciliation.
 */
export async function withMediaWrite<T>(
  driver: StorageDriver,
  work: (tx: Transaction, objects: Writes) => Promise<T>,
) {
  const created = new Set<string>()
  const replaced = new Set<string>()
  const objects: Writes = {
    async put(key, bytes, contentType) {
      const log = operation("storage")
      try {
        if (!managedMediaKey(key)) throw new Error("Unmanaged media key.")
        const stored = await driver.put(key, bytes, contentType)
        if (stored.key !== key) throw new Error("Unexpected object key.")
        created.add(stored.key)
        log.finish("ok")
        return stored
      } catch (error) {
        log.finish("failed", "provider")
        throw error
      }
    },
    retire(...keys) {
      for (const key of keys) if (key) replaced.add(key)
    },
  }
  let readyToCommit = false
  let result: T
  try {
    result = await db.transaction(async tx => {
      const value = await work(tx, objects)
      readyToCommit = true
      return value
    })
  } catch (error) {
    if (!readyToCommit) await cleanup(driver, created)
    else operation("storage").finish("deferred", "unavailable")
    throw error
  }
  for (const key of created) replaced.delete(key)
  await cleanup(driver, replaced)
  return result
}
