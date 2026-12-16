"use client"

import Image from "next/image"
import { useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ListFeedback, PageControls, useListLocation, usePagedList } from "./list-controls"
import { unionHeroMediaOption, type HeroMediaOption } from "@/lib/cms/hero-media-pure"
import type { PageSlice } from "@/lib/admin/list-query"

type ImageOption = HeroMediaOption & { thumbnailUrl: string | null; altText: string | null }
type Props = {
  value: string | null
  known: HeroMediaOption | null
  onSelect: (value: HeroMediaOption | null) => void
}

export function HeroPicker({ value, known, onSelect }: Props) {
  const [open, setOpen] = useState(false)
  const selected = unionHeroMediaOption([], value, known)[0]
  return (
    <section aria-label="Hero image" className="space-y-2">
      <p className="text-sm font-medium">Hero image</p>
      <p role="status" className="text-sm">{selected ? "Selected " + selected.filename : "No image selected"}</p>
      <div className="flex flex-wrap gap-2">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button type="button" variant="outline">Choose image</Button></DialogTrigger>
          <DialogContent className="max-h-[90dvh] min-w-0 overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Choose a hero image</DialogTitle>
              <DialogDescription className="[overflow-wrap:anywhere]">
                {selected ? "Current image · " + selected.filename : "Search active images in the media library."}
              </DialogDescription>
            </DialogHeader>
            <HeroResults value={value} onSelect={(item) => { onSelect(item); setOpen(false) }} />
          </DialogContent>
        </Dialog>
        {selected && <Button type="button" variant="ghost" onClick={() => onSelect(null)}>Remove image</Button>}
      </div>
    </section>
  )
}

function HeroResults({ value, onSelect }: Pick<Props, "value" | "onSelect">) {
  const { params, update } = useListLocation(true)
  params.set("kind", "image")
  params.set("archive", "active")
  params.set("limit", "6")
  const { data, ready, failure, mutate } = usePagedList<PageSlice & { assets: ImageOption[] }>(
    "/api/admin/media", params.toString(), "assets",
  )
  return (
    <>
      <Input type="search" aria-label="Search images" placeholder="Search images" maxLength={120}
        value={params.get("q") || ""} onChange={event => update({ q: event.target.value })} />
      <ListFeedback failure={failure} ready={ready} retry={() => void mutate()} hasData={!!data} />
      {ready && !data?.assets.length && (
        <p role="status">{params.get("q") ? "No matching images." : "Upload an image in Media first."}</p>
      )}
      <ul className="min-w-0 space-y-1" aria-label="Image results" aria-busy={!ready && !failure}>
        {data?.assets.map(asset => (
          <li key={asset.id}>
            <button type="button" aria-pressed={asset.id === value} disabled={!ready}
              className="flex w-full items-center gap-2 rounded-md border p-2 text-left text-sm hover:bg-muted aria-pressed:border-foreground disabled:opacity-50"
              onClick={() => { if (ready) onSelect(asset) }}>
              {asset.thumbnailUrl && (
                <Image unoptimized src={asset.thumbnailUrl} width="48" height="40" alt="" className="h-10 w-12 shrink-0 rounded object-cover" loading="lazy" />
              )}
              <span className="min-w-0 [overflow-wrap:anywhere]">{asset.filename}</span>
            </button>
          </li>
        ))}
      </ul>
      {data && <PageControls page={data} disabled={!ready} onPage={offset => update({ offset })} />}
    </>
  )
}
