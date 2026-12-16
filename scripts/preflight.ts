import { readiness } from "../lib/readiness"

const result = readiness(process.env, [], true)
console.log("Configuration only. Check runtime availability after deployment.")
for (const item of result.checks) {
  console.log(`[${item.state}] ${item.name} (${item.keys.join(", ")}) ${item.next}`.trim())
}
if (!result.ok) process.exitCode = 1
