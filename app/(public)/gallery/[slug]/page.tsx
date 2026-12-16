import { cache } from "react"
import { readForPage } from "@/lib/db/read"
import { GalleryPhoto } from "@/components/gallery-photo"
import { pageMetadata } from "@/lib/seo"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { isEnabled } from "@/lib/flags/resolve"
import { emptyPublishedAlbumMessage } from "@/lib/gallery/presenters"
import { getPublishedGalleryAlbumBySlug } from "@/lib/gallery/queries"

type Props = { params: Promise<{ slug: string }> }

const load = cache(async (slug: string) => {
  if (!(await isEnabled("galleries"))) notFound()
  const album = await readForPage(getPublishedGalleryAlbumBySlug(slug))
  if (!album) notFound()
  return album
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const album = await load((await params).slug)
  return pageMetadata("/gallery/" + album.slug, { title: album.title, description: album.description, image: album.coverSrc })
}

export default async function GalleryAlbumPage({ params }: Props) {
  const album = await load((await params).slug)
  return (
    <div className="mx-auto max-w-5xl px-4 py-16">
      <p className="text-sm text-muted-foreground">
        <Link href="/gallery" className="hover:underline">
          Gallery
        </Link>
      </p>
      <h1 className="mt-2 text-3xl font-bold">{album.title}</h1>
      {album.description ? <p className="mt-2 text-muted-foreground">{album.description}</p> : null}

      {album.items.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
          {emptyPublishedAlbumMessage()}
        </p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {album.items.map((item, index) => (
            <li key={item.id} className="overflow-hidden rounded-lg border">
              {item.kind === "video" ? (
                <video src={item.src} poster={item.thumbnailSrc !== item.src ? item.thumbnailSrc : undefined}
                  aria-label={item.title} controls preload="none" className="aspect-[4/3] w-full bg-muted" />
              ) : item.kind === "document" ? (
                <a className="block p-3 underline" href={item.src}>View {item.title} (PDF)</a>
              ) : (
                <GalleryPhoto src={item.src} alt={item.alt ?? ""} first={index === 0} />
              )}
              {item.kind !== "document" && <p className="p-3 text-sm font-medium">{item.title}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
