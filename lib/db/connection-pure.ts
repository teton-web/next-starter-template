import { preview } from "../deployment"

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

export function runtimeConnection(env: Record<string, string | undefined>) {
  const connection = env.DATABASE_URL || env.NEON_DATABASE_URL
  if (preview(env)) {
    try {
      if (env.DOPPLER_CONFIG && env.DOPPLER_CONFIG !== "preview") throw new Error()
      const url = new URL(connection ?? "")
      if (!/^postgres(ql)?:$/.test(url.protocol) || !url.hostname || url.hostname !== env.PREVIEW_DATABASE_HOST ||
          ["host", "port", "dbname", "service", "hostaddr", "options"].some((key) => url.searchParams.has(key))) throw new Error()
    } catch {
      throw new Error("Preview requires a separate DATABASE_URL matching PREVIEW_DATABASE_HOST.")
    }
  }
  return connection
}

/** Use the same branch and database for the direct migration connection as for runtime. */
export function migrationConnection(env: Record<string, string | undefined>): string {
  const runtime = runtimeConnection(env)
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
