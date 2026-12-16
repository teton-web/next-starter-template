import Image from "next/image"

type DocumentProps = {
  title: string
  body: string
  heroUrl?: string | null
  heroAlt?: string | null
  heroWidth?: number | null
  heroHeight?: number | null
}

export function CmsDocument({ title, body, heroUrl, heroAlt, heroWidth, heroHeight }: DocumentProps) {
  const measured = heroWidth && heroHeight && heroWidth > 0 && heroHeight > 0
  return (
    <article className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
      {heroUrl && (
        <Image src={heroUrl} alt={heroAlt ?? ""} width={measured ? heroWidth : 1200} height={measured ? heroHeight : 800}
          sizes="(max-width: 672px) calc(100vw - 2rem), 640px" loading="eager" fetchPriority="high"
          className={measured ? "mb-8 h-auto w-full rounded-lg" : "mb-8 aspect-[3/2] w-full rounded-lg bg-muted object-contain"} />
      )}
      <h1 className="text-4xl font-bold tracking-tight">{title}</h1>
      <div className="cms-prose mt-8 space-y-4 leading-relaxed" dangerouslySetInnerHTML={{ __html: body }} />
    </article>
  )
}
