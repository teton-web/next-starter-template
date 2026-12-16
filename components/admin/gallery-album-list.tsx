"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { PageSlice } from "@/lib/admin/list-query"
import { ListFeedback, PageControls, useListLocation, usePagedList } from "./list-controls"
import { editGallery, useGalleryAction } from "./gallery-actions"

type AlbumPage = PageSlice & {
  albums: { id: string; slug: string; title: string; status: "draft" | "published"; itemCount: number }[]
}

export function GalleryAlbumList() {
  const { query, update } = useListLocation()
  const { data, failure, ready, mutate } = usePagedList<AlbumPage>("/api/admin/gallery", query, "albums")
  const { run, pending, feedback } = useGalleryAction()

  function createAlbum(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    void run("Created draft album.", async () => {
      await editGallery("/api/admin/gallery", "POST", {
        title: fields.get("title"),
        slug: fields.get("slug") || null,
        description: fields.get("description") || null,
        status: "draft",
        sortOrder: Number(fields.get("sortOrder")),
      })
      form.reset()
      await mutate()
    })
  }

  return (
    <div className="container mx-auto space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Gallery albums</h1>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/media">Back to media</Link>
        </Button>
      </div>
      <form onSubmit={createAlbum} className="space-y-3 md:max-w-lg">
        <fieldset disabled={pending || !ready} className="grid min-w-0 gap-3 text-sm">
          <label>Title<Input name="title" maxLength={180} required /></label>
          <label>Slug (optional)<Input name="slug" maxLength={220} /></label>
          <label>Description<Textarea name="description" maxLength={2000} /></label>
          <label>Sort order<Input name="sortOrder" type="number" defaultValue="0" /></label>
          <Button type="submit">Create draft</Button>
        </fieldset>
        {feedback}
      </form>
      <ListFeedback failure={failure} ready={ready} hasData={!!data} retry={() => void mutate()} />
      {ready && data?.total === 0 && <p className="text-sm text-muted-foreground">No albums yet.</p>}
      {data && data.albums.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {data.albums.map((album) => (
            <li key={album.id} className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="font-medium">{album.title}</p>
                <p className="text-xs text-muted-foreground">
                  {album.status} · /gallery/{album.slug} · {album.itemCount} items
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link aria-label={`Manage ${album.title}`} href={`/admin/media/gallery/${album.id}`}>Manage</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {data && <PageControls page={data} disabled={!ready || pending} onPage={offset => update({ offset })} />}
    </div>
  )
}
