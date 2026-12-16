import { migrationConnection } from "./lib/db/connection-pure"
import { defineConfig } from "drizzle-kit"

export default defineConfig({
  schema: "./lib/db/schema",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: migrationConnection(process.env),
  },
  verbose: true,
  strict: true,
})
