"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import useSWR from "swr"
import { Button } from "@/components/ui/button"
import { requestJson, formFailure } from "@/lib/api/client"
import { updateListQuery, type PageSlice } from "@/lib/admin/list-query"

export function useListLocation(local = false) {
  const params = useSearchParams()
  const [query, setQuery] = useState(local ? "" : params.toString())
  useEffect(() => {
    if (local) return
    const restore = () => setQuery(window.location.search.slice(1))
    window.addEventListener("popstate", restore)
    return () => window.removeEventListener("popstate", restore)
  }, [local])

  function update(changes?: Record<string, string | number>, replace = false) {
    const next = changes ? updateListQuery(query, changes) : ""
    setQuery(next)
    if (local || next === query) return
    const path = window.location.pathname + (next ? "?" + next : "")
    if (replace) window.history.replaceState(null, "", path)
    else window.history.pushState(null, "", path)
  }
  return { query, params: new URLSearchParams(query), update }
}

export function usePagedList<T extends PageSlice>(endpoint: string, query: string, rows: keyof T) {
  const url = endpoint + "?" + query
  const { data, error, isValidating, mutate } = useSWR(url, async key => {
    const value = await requestJson<T>(key, { cache: "no-store" })
    if (!Array.isArray(value?.[rows]) || !Number.isInteger(value.total) || !Number.isInteger(value.offset) ||
      !Number.isInteger(value.limit) || value.limit < 1) throw new Error("Invalid list response")
    return { key, value }
  }, { keepPreviousData: true, revalidateOnFocus: false, shouldRetryOnError: false, dedupingInterval: 0 })
  // A cached response for the previous key can stay on screen but cannot be selected.
  const ready = data?.key === url && !error && !isValidating
  return { data: data?.value, failure: error ? formFailure(error).message : null, ready: !!ready, mutate }
}

export function ListFeedback({ failure, ready, retry, hasData }: {
  failure: string | null; ready: boolean; retry: () => void; hasData: boolean
}) {
  if (failure) return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
      {failure} {hasData && "Showing previous results."}
      <Button type="button" size="sm" variant="outline" onClick={retry}>Retry</Button>
    </div>
  )
  return ready ? null : <p role="status" className="text-sm">{hasData ? "Refreshing…" : "Loading…"}</p>
}

export function PageControls({ page, disabled, onPage }: {
  page: PageSlice; disabled: boolean; onPage: (offset: number) => void
}) {
  const { total, offset, limit } = page
  return (
    <nav aria-label="Results pages" className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <span aria-live="polite">{total && offset < total ? `${offset + 1}–${Math.min(offset + limit, total)} of ${total}` : `${total} results`}</span>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={disabled || offset === 0}
          onClick={() => onPage(Math.max(0, offset - limit))}>Previous</Button>
        <Button type="button" size="sm" variant="outline" disabled={disabled || offset + limit >= total}
          onClick={() => onPage(offset + limit)}>Next</Button>
      </div>
    </nav>
  )
}

export function ListFilter<T extends string>({ label, value, choices, update }: {
  label: string; value: T; choices: Record<T, string>; update: (value: T) => void
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      {label}
      <select className="min-h-10 max-w-full rounded-md border bg-background px-3 py-2" value={value}
        onChange={event => update(event.target.value as T)}>
        {(Object.keys(choices) as T[]).map(key => <option key={key} value={key}>{choices[key]}</option>)}
      </select>
    </label>
  )
}
