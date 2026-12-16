import { parsePagination } from "@/lib/api/pagination"

export type PageSlice = { limit: number; offset: number; total: number }

export function option<const Options extends readonly string[]>(value: string | null, choices: Options): Options[number] {
  return value !== null && choices.includes(value) ? value : choices[0]
}

export function contentQuery(params: URLSearchParams) {
  return {
    ...parsePagination(params, { defaultLimit: 20, maxLimit: 50 }),
    q: (params.get("q") || "").trim().slice(0, 120),
    sort: option(params.get("sort"), ["recent", "oldest", "title"]),
    status: option(params.get("status"), ["all", "draft", "in_review", "published", "scheduled", "live"]),
    type: option(params.get("type"), ["all", "page", "article"]),
  }
}

export function mediaQuery(params: URLSearchParams) {
  return {
    ...parsePagination(params, { defaultLimit: 12, maxLimit: 48 }),
    q: (params.get("q") || "").trim().slice(0, 120),
    sort: option(params.get("sort"), ["recent", "oldest", "name", "size"]),
    kind: option(params.get("kind"), ["all", "image", "video", "document"]),
    archive: option(params.get("archive"), ["active", "archived", "all"]),
    usage: option(params.get("usage"), ["all", "used", "unused", "purgeable"]),
    alt: option(params.get("alt"), ["all", "missing", "present"]),
  }
}

export type MediaQuery = ReturnType<typeof mediaQuery>

export function updateListQuery(before: string, changes: Record<string, string | number>) {
  const params = new URLSearchParams(before)
  if (!Object.hasOwn(changes, "offset")) params.delete("offset")
  for (const [key, value] of Object.entries(changes)) {
    if (value === "" || value === 0) params.delete(key)
    else params.set(key, String(value))
  }
  return params.toString()
}
