import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { previewDocument, sendSample } from "../emails/preview"

async function main() {
  const args = process.argv.slice(2)
  if (args.length) {
    await sendSample(args, process.env)
    console.log("One test message accepted.")
    return
  }
  const proof = await previewDocument()
  const file = join(mkdtempSync(join(tmpdir(), "mail-proof-")), "index.html")
  writeFileSync(file, proof, { mode: 0o600 })
  console.log(pathToFileURL(file).href)
}

main().catch(() => {
  console.error("Email proof failed. Check the command, template and sender configuration in docs/EMAIL.md.")
  process.exitCode = 1
})
