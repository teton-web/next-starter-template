"use client"

import useSWR from "swr"
import { useRef, useState } from "react"
import Link from "next/link"
import { formFailure, requestJson } from "@/lib/api/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cmsPreviewPath } from "@/lib/cms/preview-pure"

type Entry = {
  id: string
  title: string
  slug: string
  entryType: "page" | "article"
  status: string
  livePath: string | null
  publishAt: string | null
  withdrawnAt: string | null
  routePath: string
}

export default function AdminContentPage() {
  const [title, setTitle] = useState("")
  const [entryType, setEntryType] = useState<"page" | "article">("page")
  const [failure, setFailure] = useState("")
  const [pending, setPending] = useState(false)
  const titleInput = useRef<HTMLInputElement>(null)
  const { data, error, mutate } = useSWR<{entries: Entry[]}>("/api/admin/cms", requestJson)
  const entries: Entry[] = Array.isArray(data?.entries) ? data.entries : []
  const listError = !!error

  async function createEntry(event: React.FormEvent) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setFailure("")
    try {
      await requestJson("/api/admin/cms", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, entryType }),
      })
      setTitle("")
      await mutate()
    } catch (err) {
      setFailure(formFailure(err).message)
      requestAnimationFrame(() => titleInput.current?.focus())
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="container mx-auto space-y-8 px-4 py-8">
      <h1 className="text-2xl font-bold">Content</h1>
      <form onSubmit={createEntry} className="flex flex-wrap gap-3">
        <Input ref={titleInput} aria-label="Title" disabled={pending} aria-invalid={!!failure}
          aria-describedby={failure ? "create-error" : undefined} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Title" required />
        <select
          className="rounded-md border bg-background px-3 py-2 text-sm"
          aria-label="Content type" disabled={pending}
          value={entryType}
          onChange={(e) => setEntryType(e.target.value as "page" | "article")}
        >
          <option value="page">Page</option>
          <option value="article">Article</option>
        </select>
        <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create draft"}</Button>
        {failure && <p role="alert" id="create-error" className="w-full">{failure}</p>}
      </form>
      {listError && <p role="alert">Unable to refresh content. <Button onClick={() => void mutate()}>Retry</Button></p>}
      {!data ? (
        listError ? null : <p role="status" className="text-sm text-muted-foreground">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No content yet. Create a draft with the form above.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 [overflow-wrap:anywhere]">
              <div>
                <p className="font-medium">{entry.title}</p>
                <p className="text-xs text-muted-foreground">
                  {entry.entryType} · {entry.status === "published" ? "Published" : entry.status === "in_review" ? "In review" : "draft"} · {entry.routePath}
                  {entry.publishAt && ` · Scheduled after ${new Date(entry.publishAt).toUTCString()}`}
                  {entry.livePath && !entry.withdrawnAt ? ` · Live at ${entry.livePath}` : " · Offline"}
                </p>
              </div>
              <div className="flex gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href={cmsPreviewPath(entry.id)}>Preview</Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/admin/content/${entry.id}`}>Edit</Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
