import { mkdir, unlink, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { managedMediaKey } from "./keys"
import type { StorageDriver, StoragePutResult } from "./types"

export function createLocalDriver(): StorageDriver {
  const resolve = (key: string) => {
    if (!managedMediaKey(key)) throw new Error("Unmanaged media key.")
    return join(process.cwd(), "public", "media", key.slice("media/".length))
  }
  return {
    name: "local",
    async put(key, body): Promise<StoragePutResult> {
      const filepath = resolve(key)
      await mkdir(dirname(filepath), { recursive: true })
      await writeFile(filepath, body, { flag: "wx" })
      return { key, url: `/${key}` }
    },
    async delete(key) {
      try {
        await unlink(resolve(key))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
      }
    },
  }
}
