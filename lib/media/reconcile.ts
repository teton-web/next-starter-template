import { opendir, stat } from "node:fs/promises"
import { join } from "node:path"
import { list } from "@vercel/blob"
import { managedMediaKey } from "@/lib/storage/keys"
import { referencedKeys } from "./writes"

type StoredObject = { key: string; modified: Date; bytes: number }
type Listing = (cursor?: string) => Promise<{
  blobs: { pathname: string; size: number; uploadedAt: Date }[]
  cursor?: string
  hasMore: boolean
}>

export async function* blobInventory(token: string, fetchPage: Listing = cursor =>
  list({ cursor, prefix: "media/", limit: 100, token })): AsyncGenerator<StoredObject> {
  let cursor
  do {
    const page = await fetchPage(cursor)
    for (const blob of page.blobs) yield { key: blob.pathname, modified: blob.uploadedAt, bytes: blob.size }
    if (!page.hasMore) break
    if (!page.cursor || cursor === page.cursor) throw new Error("Incomplete inventory.")
    cursor = page.cursor
  } while (cursor)
}

export async function* localInventory(root: string, dir = "media"): AsyncGenerator<StoredObject> {
  let directory
  try {
    directory = await opendir(join(root, dir))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT" && dir === "media") return
    throw error
  }
  for await (const entry of directory) {
    const key = dir + "/" + entry.name
    if (entry.isDirectory()) yield* localInventory(root, key)
    if (entry.isFile()) {
      const file = await stat(join(root, key))
      yield { key, modified: file.mtime, bytes: file.size }
    }
  }
}

// A missing reference is a review candidate, never permission to remove a file.
export async function reconcileMedia(
  objects: AsyncIterable<StoredObject>,
  report: (key: string) => void,
  now = Date.now(),
  lookup = referencedKeys,
) {
  const result = { examined: 0, skipped: 0, referenced: 0, candidates: 0, candidateBytes: 0 }
  const pending: StoredObject[] = []
  async function flush() {
    if (!pending.length) return
    const referenced = await lookup(pending.map(item => item.key))
    for (const item of pending) {
      if (referenced.has(item.key)) result.referenced++
      else {
        result.candidates++
        result.candidateBytes += item.bytes
        report(item.key)
      }
    }
    pending.length = 0
  }
  for await (const item of objects) {
    result.examined++
    if (!managedMediaKey(item.key) || !(now - item.modified.getTime() >= 86400000)) {
      result.skipped++
      continue
    }
    pending.push(item)
    if (pending.length === 100) await flush()
  }
  await flush()
  return result
}
