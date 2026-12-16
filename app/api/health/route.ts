import { operation } from "@/lib/operations"
import { sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { jsonOk } from "@/lib/api/helpers"

export async function GET() {
  const check = operation("database")
  try {
    await db.execute(sql`select 1`)
    check.finish("ok")
    return jsonOk({ ok: true })
  } catch {
    check.finish("failed", "unavailable")
    return jsonOk({ ok: false }, 503)
  }
}
