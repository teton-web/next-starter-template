"use client"

import useSWR from "swr"
import Link from "next/link"
import { useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { formFailure, requestJson } from "@/lib/api/client"
import type { GalleryAlbumView } from "@/lib/gallery/presenters"
import type { PageSlice } from "@/lib/admin/list-query"
import { ListFeedback, PageControls, useListLocation, usePagedList } from "./list-controls"
import { editGallery, useGalleryAction } from "./gallery-actions"

type LibraryPage = PageSlice & {
  assets: { id: string; title: string | null; filename: string }[]
}

export function GalleryAlbumDetail({ albumId }: { albumId: string }) {
  const router = useRouter()
  const endpoint = "/api/admin/gallery/" + encodeURIComponent(albumId)
  const { data, error, isValidating, mutate } = useSWR(endpoint,
    key => requestJson<{ album: GalleryAlbumView }>(key, { cache: "no-store" }),
    { shouldRetryOnError: false, revalidateOnFocus: false })
  const { query, params, update } = useListLocation(true)
  const library = usePagedList<LibraryPage>("/api/admin/media", query, "assets")
  const { run, pending, feedback } = useGalleryAction()
  const [cover, setCover] = useState<string | null>(null)
  const [uploadedId, setUploadedId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const album = data?.album
  const ready = !!album && !error && !isValidating
  const status = <ListFeedback failure={error ? formFailure(error).message : null} ready={ready}
    hasData={!!album} retry={() => void mutate()} />

  if (!album) return <div className="space-y-4 p-6">{status}<Link href="/admin/media/gallery">All albums</Link></div>

  const inAlbum = new Set(album.items.map(item => item.id))
  const currentCover = cover ?? album.coverMediaAssetId ?? ""
  const retryId = uploadedId && !inAlbum.has(uploadedId) ? uploadedId : null

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter)
    void run("Album saved.", async () => {
      await editGallery(endpoint, "PATCH", {
        title: fields.get("title"), slug: fields.get("slug"),
        description: fields.get("description") || null,
        status: fields.get("status") || undefined,
        coverMediaAssetId: fields.get("cover") || null,
        sortOrder: Number(fields.get("sortOrder")),
      })
      await mutate()
      setCover(null)
    })
  }

  async function attach(id: string) {
    try {
      await editGallery(endpoint + "/items", "POST", { mediaAssetId: id })
      if (!uploadedId || id === uploadedId) setUploadedId(null)
    } finally {
      // A dropped response may still have attached the item.
      await mutate()
    }
  }

  function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const body = new FormData(form)
    void run("Uploaded and attached.", async () => {
      const result = await requestJson<{ id: string }>("/api/upload", { method: "POST", body })
      if (!result.id) throw new Error("Missing asset")
      form.reset()
      setUploadedId(result.id)
      void library.mutate()
      await attach(result.id)
    })
  }

  function move(index: number, direction: -1 | 1) {
    const item = album?.items[index]
    const other = album?.items[index + direction]
    if (!item || !other) return
    void run("Order updated.", async () => {
      try {
        await editGallery(endpoint + "/items", "PATCH", {
          mediaAssetId: item.id, sortOrder: other.sortOrder, swapWith: other.id,
        })
      } finally {
        await mutate()
      }
    })
  }

  function remove(id: string) {
    void run("Removed from album.", async () => {
      await editGallery(endpoint + "/items?mediaAssetId=" + encodeURIComponent(id), "DELETE")
      if (currentCover === id) setCover(null)
      await mutate()
    })
  }

  function removeAlbum() {
    void run("Album deleted.", async () => {
      await editGallery(endpoint, "DELETE")
      router.replace("/admin/media/gallery")
    })
  }

  return (
    <div className="container mx-auto max-w-3xl space-y-4 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Album</h1>
        <Button asChild variant="outline" size="sm"><Link href="/admin/media/gallery">All albums</Link></Button>
      </div>
      {status}
      {feedback}
      <fieldset disabled={pending || !ready} className="min-w-0 space-y-6">
        <form className="grid gap-3" onSubmit={save}>
          <Label htmlFor="album-title">Title</Label>
          <Input id="album-title" name="title" defaultValue={album.title} required maxLength={180} />
          <Label htmlFor="album-slug">Slug</Label>
          <Input id="album-slug" name="slug" defaultValue={album.slug} required maxLength={220} />
          <Label htmlFor="album-description">Description</Label>
          <Textarea id="album-description" name="description" defaultValue={album.description ?? ""} maxLength={2000} />
          <Label htmlFor="album-sort-order">Sort order</Label>
          <Input id="album-sort-order" name="sortOrder" type="number" defaultValue={album.sortOrder} />
          <Label htmlFor="album-cover">Cover image</Label>
          <select id="album-cover" className="min-h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm"
            name="cover" value={inAlbum.has(currentCover) ? currentCover : ""} onChange={e => setCover(e.target.value)}>
            <option value="">Cover (first item if empty)</option>
            {album.items.filter(item => item.kind === "image").map(item =>
              <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Save</Button>
            {album.status === "published" ?
              <Button type="submit" name="status" value="draft" variant="outline">Unpublish</Button> :
              <Button type="submit" name="status" value="published">Publish</Button>}
            <Button type="button" variant="destructive" onClick={() => setDeleting(true)}>Delete album</Button>
          </div>
          {deleting && <div className="space-y-2 rounded-md border p-3">
            <p>Delete this album permanently? Files will stay in the library.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setDeleting(false)}>Cancel</Button>
              <Button type="button" variant="destructive" onClick={removeAlbum}>Confirm deletion</Button>
            </div>
          </div>}
          {album.status === "published" && <p className="text-sm">This album is public. Media changes are visible immediately.</p>}
        </form>

        <form onSubmit={upload} className="grid min-w-0 gap-3 text-sm">
          <label>File<Input name="file" type="file" required /></label>
          <label>Alt text<Input name="altText" maxLength={180} /></label>
          <Button type="submit" disabled={!!retryId}>Upload into album</Button>
        </form>
        {retryId && <div className="space-y-2 rounded-md border p-3">
          <p role="alert">The file is saved in the library. Check the album or retry attaching it here.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void run("Attached.", () => attach(retryId))}>Retry attachment</Button>
            <Button variant="outline" onClick={() => setUploadedId(null)}>Keep in library only</Button>
          </div>
        </div>}

        <section className="space-y-2" aria-labelledby="album-items">
          <h2 id="album-items" className="text-lg font-semibold">Album media</h2>
          {!album.items.length && <p className="text-sm text-muted-foreground">No media in this album yet.</p>}
          <ul className="space-y-3">
            {album.items.map((item, index) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                {item.kind === "image" && item.thumbnailSrc &&
                  <Image unoptimized width={64} height={64} src={item.thumbnailSrc} alt="" className="size-16 rounded object-cover" />}
                <p className="min-w-24 flex-1 text-sm [overflow-wrap:anywhere]">{item.title}</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label={item.title}>
                  <Button size="sm" variant="outline" disabled={index === 0} onClick={() => move(index, -1)}>Up</Button>
                  <Button size="sm" variant="outline" disabled={index === album.items.length - 1} onClick={() => move(index, 1)}>Down</Button>
                  <Button size="sm" variant="destructive" onClick={() => remove(item.id)}>Remove</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-3" aria-labelledby="album-library">
          <h2 id="album-library" className="text-lg font-semibold">Add from library</h2>
          <Input type="search" aria-label="Search library" value={params.get("q") || ""}
            onChange={event => update({ q: event.target.value })} placeholder="Search library" maxLength={120} />
          <ListFeedback failure={library.failure} ready={library.ready} hasData={!!library.data} retry={() => void library.mutate()} />
          {library.ready && library.data?.total === 0 && <p className="text-sm">No matching files.</p>}
          {library.data && <>
            <ul className="divide-y rounded-lg border">
              {library.data.assets.map(asset => (
                <li key={asset.id} className="flex items-center justify-between gap-3 px-4 py-2">
                  <span className="truncate text-sm">{asset.title || asset.filename}</span>
                  <Button size="sm" variant="outline" disabled={!library.ready || inAlbum.has(asset.id)}
                    onClick={() => void run("Attached.", () => attach(asset.id))}>
                    {inAlbum.has(asset.id) ? "Attached" : "Attach"}
                  </Button>
                </li>
              ))}
            </ul>
            <PageControls page={library.data} disabled={!library.ready} onPage={offset => update({ offset })} />
          </>}
        </section>
      </fieldset>
    </div>
  )
}
