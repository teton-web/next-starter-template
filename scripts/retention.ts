import { db } from "@/lib/db"
import { retentionReport } from "@/lib/admin/retention"

async function main() {
  if (process.argv.length !== 2 || !(process.env.DATABASE_URL || process.env.NEON_DATABASE_URL)) {
    throw new Error("A configured database and no arguments are required.")
  }
  try {
    console.log(JSON.stringify({ readOnly: true, review: await retentionReport() }, null, 2))
  } finally {
    await db.$client.end()
  }
}

main().catch(() => {
  console.error("Report unavailable. Check the environment, migrations and read permissions. This command accepts no arguments.")
  process.exitCode = 1
})
