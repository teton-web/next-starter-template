"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { formFailure, requestJson } from "@/lib/api/client"
import { mediaQuery } from "@/lib/admin/list-query"
import { BATCH_LIMIT, type MediaAction, type BatchResult } from "@/lib/media/batch"

function download(csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = "media-inventory.csv"
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export function MediaBatch({ selected, query, disabled, clear, done }: {
  selected: string[]
  query: string
  disabled: boolean
  clear: () => void
  done: (completed: string[]) => Promise<void>
}) {
  const [action, setAction] = useState<MediaAction>("archive")
  const [filenames, setFilenames] = useState(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [result, setResult] = useState<BatchResult | null>(null)
  const [applied, setApplied] = useState(false)
  const filter = mediaQuery(new URLSearchParams(query))

  async function run(stage: "preview" | "apply") {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      const response = await requestJson<BatchResult>("/api/admin/media/batch", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage, query, action, ids: selected, filenames,
          reviewed: stage === "apply" ? result?.rows.filter(row => !row.reason).map(({ id, version }) => ({ id, version })) : undefined,
        }),
      })
      setResult(response)
      if (stage === "apply") {
        setApplied(true)
        if (response.csv) download(response.csv)
        await done(response.rows.filter(row => !row.reason).map(row => row.id))
      }
    } catch (err) {
      setError(formFailure(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
      <p role="status" className="py-2 text-sm">{selected.length} of {BATCH_LIMIT} selected</p>
      <label className="grid gap-1 text-sm">Action
        <select className="min-h-10 rounded-md border bg-background px-3" value={action}
          onChange={event => setAction(event.target.value as MediaAction)}>
          <option value="archive">Archive</option>
          <option value="restore">Restore</option>
          <option value="export">Export CSV</option>
        </select>
      </label>
      {action === "export" && <label className="flex items-center gap-2 py-2 text-sm">
        <input type="checkbox" checked={filenames} onChange={event => setFilenames(event.target.checked)} />Include filenames
      </label>}
      <Dialog open={open} onOpenChange={next => {
        if (busy) return
        setOpen(next)
        if (next) {
          setResult(null)
          setApplied(false)
          void run("preview")
        }
      }}>
        <DialogTrigger asChild><Button disabled={disabled || !selected.length}>Review selection</Button></DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto [overflow-wrap:anywhere]" showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>{applied ? "Completed" : "Review"} · {action === "export" ? "CSV export" : action}</DialogTitle>
            <DialogDescription>
              {filter.q ? "Search “" + filter.q + "” · " : ""}{filter.archive} files · type {filter.kind} · usage {filter.usage} · alt text {filter.alt}.
              {" "}Only selected files matching these filters qualify. No notifications will be sent.
            </DialogDescription>
          </DialogHeader>
          {action === "export" && <p className="text-sm">ID, type, size, dimensions, alt-text status, usage, visibility, creation time{filenames ? " and filename" : ""}.</p>}
          {busy && <p role="status">Checking selection…</p>}
          {error && <p role="alert">{error}</p>}
          {result && <>
            <p role="status">{result.rows.length} selected · {result.affected} {applied ? "processed" : "eligible"} · {result.excluded} excluded</p>
            <ul className="max-h-64 divide-y overflow-y-auto text-sm" tabIndex={0} aria-label="Selected files">
              {result.rows.map(row => <li key={row.id} className="py-2">
                <strong>{row.filename || "Unavailable file"}</strong> · {row.reason || (applied ? "Processed" : "Eligible")}
              </li>)}
            </ul>
          </>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>{applied ? "Done" : "Cancel"}</Button>
            {error && <Button disabled={busy} onClick={() => { setApplied(false); void run("preview") }}>Refresh review</Button>}
            {result && !applied && !error && <Button disabled={busy || !result.affected || disabled}
              onClick={() => void run("apply")}>{action === "export" ? "Download CSV" : "Confirm " + action}</Button>}
          </div>
        </DialogContent>
      </Dialog>
      <Button variant="outline" disabled={!selected.length} onClick={clear}>Clear selection</Button>
    </div>
  )
}
