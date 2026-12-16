"use client"

import Image from "next/image"
import { useRef, useState } from "react"
import { BATCH_LIMIT } from "@/lib/media/batch"
import { ImageDescription } from "@/components/admin/image-description"
import { MediaBatch } from "@/components/admin/media-batch"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MediaCropDialog, type MediaCropAsset } from "@/components/admin/media-crop-dialog"
import { ListFeedback, ListFilter, PageControls, useListLocation, usePagedList } from "@/components/admin/list-controls"
import { mediaQuery, type PageSlice } from "@/lib/admin/list-query"
import { formFailure, requestJson } from "@/lib/api/client"

type Asset = MediaCropAsset & {
  thumbnailUrl: string | null
  altText: string | null
  archivedAt: string | null
  canPurge: boolean
}

type Library = PageSlice & {
  assets: Asset[]
  stats: { totalAssets: number; totalBytes: number; unusedAssetCount: number; missingAltCount: number }
  canManage: boolean
}

export default function AdminMediaPage() {
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [selected, setSelected] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  const [cropAsset, setCropAsset] = useState<Asset | null>(null)
  const cropTrigger = useRef<HTMLButtonElement | null>(null)
  const { query, params, update } = useListLocation()
  const filters = mediaQuery(params)
  const { data, ready, failure, mutate } = usePagedList<Library>("/api/admin/media", query, "assets")

  async function change(run: () => Promise<string>) {
    if (pending) return
    setPending(true)
    setMessage("")
    setError("")
    try {
      setMessage(await run())
      await mutate()
    } catch (err) {
      setError(formFailure(err).message)
    } finally {
      setPending(false)
    }
  }

  async function onUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const body = new FormData(form)
    await change(async () => {
      await requestJson("/api/admin/media", { method: "POST", body })
      form.reset()
      if (query) update()
      return "Uploaded"
    })
  }

  function archive(id: string, archived: boolean) {
    return change(async () => {
      await requestJson("/api/admin/media", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, archived }),
      })
      return archived ? "Archived. Restore from Archived files." : "Restored."
    })
  }

  function purge(asset: Asset) {
    if (!window.confirm("Permanently delete " + asset.filename + " and its unreferenced files?")) return
    return change(async () => {
      await requestJson("/api/admin/media?id=" + encodeURIComponent(asset.id), { method: "DELETE" })
      return "Deleted."
    })
  }

  return (
    <div className="container mx-auto min-w-0 space-y-6 px-4 py-8">
      <h1 className="text-2xl font-bold">Media library</h1>
      <form onSubmit={onUpload} className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 gap-1 text-sm">File
          <Input disabled={pending} name="file" type="file" accept="image/png,image/jpeg,image/webp,application/pdf,video/mp4" required />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">Alt text
          <Input disabled={pending} name="altText" maxLength={180} placeholder="Describe the image" />
        </label>
        <Button type="submit" disabled={pending}>Upload</Button>
      </form>
      {pending && <p role="status">Saving…</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-[1_1_15rem] gap-1 text-sm">Search media
          <Input id="search-media" type="search" maxLength={120} placeholder="Filename, title or alt text"
            value={params.get("q") || ""} onChange={event => update({ q: event.target.value }, true)} />
        </label>
        <ListFilter label="File type" value={filters.kind} choices={{ all: "All", image: "Images", video: "Videos", document: "Documents" }}
          update={kind => update({ kind })} />
        <ListFilter label="Visibility" value={filters.archive} choices={{ active: "Active", archived: "Archived", all: "All" }}
          update={archive => update({ archive })} />
        <ListFilter label="Image description" value={filters.alt} choices={{ all: "Any", missing: "Missing", present: "Present" }}
          update={alt => update({ alt })} />
        <ListFilter label="Usage" value={filters.usage} choices={{ all: "All", used: "Used", unused: "Unused", purgeable: "Purgeable" }}
          update={usage => update({ usage })} />
        <ListFilter label="Sort" value={filters.sort} choices={{ recent: "Newest", oldest: "Oldest", name: "Filename", size: "Largest" }}
          update={sort => update({ sort })} />
        <Button variant="outline" onClick={() => update()}>Reset filters</Button>
      </div>
      <ListFeedback failure={failure} ready={ready} retry={() => void mutate()} hasData={!!data} />
      {data && <>
        <p className="text-sm text-muted-foreground">
          {data.total} matching · {data.stats.totalBytes.toLocaleString()} bytes · {data.stats.unusedAssetCount} unused · {data.stats.missingAltCount} missing alt text
        </p>
        {data.canManage && <MediaBatch key={query} selected={selected} query={query} disabled={!ready || pending}
          clear={() => setSelected([])}
          done={async completed => {
            setSelected(previous => previous.filter(id => !completed.includes(id)))
            await mutate()
          }} />}
        <PageControls page={data} disabled={!ready} onPage={offset => update({ offset })} />
        {ready && data.assets.length === 0 && <p role="status">{query ? "No matching files." : "Upload your first file to get started."}</p>}
        <ul aria-label="Files" aria-busy={!ready && !failure} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.assets.map((asset) => (
            <li key={asset.id} className="min-w-0 space-y-2 rounded-lg border p-3">
              {data.canManage && <label className="flex min-h-8 items-center gap-2 text-sm">
                <input type="checkbox" aria-label={"Select " + asset.filename} checked={selected.includes(asset.id)}
                  disabled={!ready || pending || (selected.length >= BATCH_LIMIT && !selected.includes(asset.id))}
                  onChange={event => setSelected(event.target.checked ? [...selected, asset.id] : selected.filter(id => id !== asset.id))} />
                Select
              </label>}
              {asset.kind === "image" && asset.thumbnailUrl && (
                <Image unoptimized src={asset.thumbnailUrl} alt={asset.altText ?? ""} width={400} height={300} loading="lazy"
                  className="h-32 w-full rounded bg-muted object-contain" />
              )}
              <p className="text-sm font-medium [overflow-wrap:anywhere]">{asset.filename}</p>
              <p className="text-xs text-muted-foreground">
                {asset.kind} · {asset.usageCount} uses {asset.archivedAt ? "· archived" : ""}
                {asset.kind === "image" && !asset.altText?.trim() && " · missing alt text"}
              </p>
              <fieldset disabled={pending || !ready} className="flex min-w-0 flex-wrap gap-2">
                <legend className="sr-only">Actions for {asset.filename}</legend>
                {asset.kind === "image" && !asset.archivedAt && (
                  <Button size="sm" variant="outline" onClick={event => { cropTrigger.current = event.currentTarget; setCropAsset(asset) }}>Crop</Button>
                )}
                {asset.kind === "image" && !asset.archivedAt && (
                  <ImageDescription asset={asset} onSaved={async () => {
                    setMessage("Image description updated.")
                    await mutate()
                    if (filters.alt !== "all" || filters.q) document.getElementById("search-media")?.focus()
                  }} />
                )}
                <Button size="sm" variant="outline" disabled={!asset.archivedAt && asset.usageCount > 0}
                  onClick={() => void archive(asset.id, !asset.archivedAt)}>{asset.archivedAt ? "Restore" : "Archive"}</Button>
                {asset.canPurge && <Button size="sm" variant="destructive" onClick={() => void purge(asset)}>Purge</Button>}
              </fieldset>
            </li>
          ))}
        </ul>
      </>}
      <MediaCropDialog asset={cropAsset} open={cropAsset !== null} onOpenChange={open => {
        if (!open) {
          setCropAsset(null)
          requestAnimationFrame(() => cropTrigger.current?.focus())
        }
      }} onSaved={async () => { await mutate() }} />
    </div>
  )
}
