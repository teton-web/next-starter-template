import { del, put } from "@vercel/blob"
import type { StorageDriver, StoragePutResult } from "./types"

export function createBlobDriver(token: string, sdk = { put, del }): StorageDriver {
  return {
    name: "vercel-blob",
    async put(key, body, contentType): Promise<StoragePutResult> {
      const result = await sdk.put(key, body, {
        token,
        access: "public",
        addRandomSuffix: false,
        allowOverwrite: false,
        contentType,
      })
      return { key: result.pathname || key, url: result.url }
    },
    async delete(key) {
      await sdk.del(key, { token })
    },
  }
}
