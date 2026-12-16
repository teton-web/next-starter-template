import Image from "next/image"

export function GalleryPhoto({ src, alt, first = false }: { src: string; alt: string; first?: boolean }) {
  return (
    <div className="relative aspect-[4/3] w-full bg-muted">
      <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 320px, (min-width: 640px) 48vw, 100vw"
        loading={first ? "eager" : "lazy"} className="object-cover" />
    </div>
  )
}
