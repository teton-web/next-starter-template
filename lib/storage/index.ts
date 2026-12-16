import { blobToken, preview } from "../deployment"
import { createBlobDriver } from "./blob-driver"
import { createLocalDriver } from "./local-driver"
import { isObjectStorageRequired, type StorageDriver } from "./types"

export { isObjectStorageRequired } from "./types"
export type { StorageDriver, StoragePutResult } from "./types"

export function getStorageDriver(env = process.env): StorageDriver | null {
  const token = blobToken(env)
  if (token) {
    return createBlobDriver(token)
  }
  if (!isObjectStorageRequired(env) && !preview(env)) {
    return createLocalDriver()
  }
  return null
}

export function storageNotConfiguredMessage() {
  return "Object storage is not configured. Use PREVIEW_BLOB_READ_WRITE_TOKEN for preview or BLOB_READ_WRITE_TOKEN for production."
}
