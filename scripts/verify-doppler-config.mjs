import { parseArgs } from "node:util"
import { dopplerKeys, readBinding } from "./provider-binding.mjs"

try {
  const { values } = parseArgs({ options: {
    project: { type: "string", short: "p" }, config: { type: "string", short: "c" },
  } })
  const binding = readBinding(values.project, values.config ?? process.env.DOPPLER_CONFIG ?? "development")
  const names = dopplerKeys(binding)
  const missing = ["DATABASE_URL", "AUTH_SECRET", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SITE_NAME"]
    .filter((key) => !names.has(key))
  if (missing.length) {
    console.error("Missing names in the selected config:", missing.join(", "))
    process.exitCode = 1
  } else console.log("The project binding and required environment names match.")
} catch {
  console.error("Check the package name, doppler.yaml, local development binding and CLI access.")
  process.exitCode = 1
}
