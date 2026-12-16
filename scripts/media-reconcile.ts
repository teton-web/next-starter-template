import { createHash } from "node:crypto"
import { join } from "node:path"
import { blobToken, preview } from "@/lib/deployment"
import { isObjectStorageRequired } from "@/lib/storage/types"
import { blobInventory, localInventory, reconcileMedia } from "@/lib/media/reconcile"

async function main() {
  const args = process.argv.slice(2)
  if (args.some(arg => !["--dry-run", "--show-keys"].includes(arg))) throw new Error("Unsupported options.")
  const token = blobToken()
  if (!token && (preview() || isObjectStorageRequired() || process.env.DOPPLER_CONFIG === "production")) {
    throw new Error("Missing hosted store.")
  }
  const inventory = token ? blobInventory(token) : localInventory(join(process.cwd(), "public"))
  console.log("Read-only media inventory", token ? "Blob" : "local")
  const stats = await reconcileMedia(inventory, key => {
    const ref = createHash("sha256").update(key).digest("hex").slice(0, 16)
    console.log("Review", args.includes("--show-keys") ? key : ref)
  })
  console.log(stats)
}

main().catch(() => {
  console.error("Inventory incomplete. Check options, database and store bindings. No objects were changed.")
  process.exitCode = 1
})
