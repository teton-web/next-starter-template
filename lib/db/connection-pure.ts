/** True when DATABASE_URL points at a local TCP Postgres (CI service / docker), not Neon. */
export function isLocalTcpPostgresUrl(url: string | undefined | null) {
  if (!url?.trim()) return false
  try {
    const host = new URL(url).hostname
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]"
  } catch {
    return false
  }
}

/** Use the same branch and database for the direct migration connection as for runtime. */
export function migrationConnection(env: Record<string, string | undefined>): string {
  const runtime = env.DATABASE_URL || env.NEON_DATABASE_URL
  const direct = env.DATABASE_URL_UNPOOLED || runtime
  if (!runtime || !direct) throw new Error("DATABASE_URL is required for migrations.")
  try {
    const source = new URL(runtime)
    const target = new URL(direct)
    if (![source, target].every((url) => /^postgres(ql)?:$/.test(url.protocol) &&
      url.hostname && !["host", "hostaddr", "port", "dbname", "service"].some((key) => url.searchParams.has(key))) ||
      source.hostname.replace(/-pooler(?=\.|$)/, "") !== target.hostname ||
      /-pooler(?:\.|$)/.test(target.hostname) || target.pathname !== source.pathname ||
      (isLocalTcpPostgresUrl(runtime) && source.port !== target.port)) throw new Error()
    return direct
  } catch {
    throw new Error("Use DATABASE_URL_UNPOOLED for the same database and branch as DATABASE_URL.")
  }
}
