import { Pool as NeonPool } from "@neondatabase/serverless"
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless"
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres"
import { Pool as PgPool } from "pg"
import { isLocalTcpPostgresUrl, runtimeConnection } from "./connection-pure"
import * as schema from "./schema"

const connectionString = runtimeConnection(process.env)

function createDb() {
  if (isLocalTcpPostgresUrl(connectionString)) {
    return drizzlePg(new PgPool({ connectionString, allowExitOnIdle: true }), { schema })
  }
  return drizzleNeon(new NeonPool({ connectionString }), { schema })
}

export const db = createDb()
