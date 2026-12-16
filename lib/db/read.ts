import { operation } from "@/lib/operations"

// Keep query text, arguments and provider errors out of framework error reporting.
// Only wrap a database read. Framework redirects and notFound() must stay outside it.
export async function readForPage<T>(query: PromiseLike<T>): Promise<T> {
  const check = operation("database")
  try {
    return await query
  } catch {
    const reference = check.finish("failed", "unavailable")
    throw new Error("Data unavailable (" + reference + ")")
  }
}
