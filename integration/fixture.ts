import { Client } from "pg"
import { realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

/** Guard all integration fixture writes, including direct launches of test files. */
export async function fixtureConnection() {
  const data = process.env.DISPOSABLE_TEST_DIR
  const connectionString = process.env.DATABASE_URL
  if (!data || !connectionString || !data.startsWith(join(realpathSync(tmpdir()), "site-pg-")) ||
    !/^postgresql:\/\/tester:[0-9a-f]{48}@127\.0\.0\.1:\d+\/postgres$/.test(connectionString) ||
    process.env.DATABASE_URL_UNPOOLED !== connectionString) throw new Error("Use bun run e2e.")
  const client = new Client({ connectionString })
  await client.connect()
  const { rows } = await client.query("select current_setting('data_directory') as path")
  if (rows[0]?.path !== data) {
    await client.end()
    throw new Error("Disposable database mismatch.")
  }
  return client
}
