import { ArrowRight } from "lucide-react"
import Link from "next/link"
import { AccountLink } from "@/components/account-link"
import { Button } from "@/components/ui/button"
import { pageMetadata } from "@/lib/seo"
import { siteIdentity } from "@/lib/site-identity"

export const metadata = pageMetadata("/")

export default function Home() {
  const { name, description } = siteIdentity()

  return (
    <div className="mx-auto grid max-w-5xl items-center gap-12 px-4 py-12 sm:py-20 md:grid-cols-[1.15fr_1fr] md:py-28">
      <div className="space-y-7">
        <h1 className="text-5xl leading-tight font-semibold tracking-[-0.045em] sm:text-6xl lg:text-7xl">{name}</h1>
        <p className="max-w-md text-lg leading-relaxed text-pretty text-muted-foreground sm:text-xl">{description}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" asChild>
            <Link href="/articles">Read articles <ArrowRight aria-hidden="true" /></Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/contact">Contact</Link>
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Manage this site?{" "}
          <AccountLink className="font-medium text-primary underline underline-offset-4" href="/login">Sign in</AccountLink>
        </p>
      </div>
      <CoverArt />
    </div>
  )
}

// Decorative inline artwork keeps the empty installation independent of remote image services.
function CoverArt() {
  return (
    <svg viewBox="0 0 440 388" className="mx-auto w-full max-w-sm text-primary md:max-w-none" aria-hidden="true">
      <defs>
        <clipPath id="cover-window"><rect width="239" height="186" x="103" y="78" rx="6" /></clipPath>
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="77" y="55" width="285" height="279" rx="14" transform="rotate(-14 220 194)" className="fill-secondary" />
        <rect x="77" y="55" width="285" height="279" rx="14" transform="rotate(12 220 194)" className="fill-primary" />
        <rect x="80" y="55" width="285" height="279" rx="14" className="fill-card" />
      </g>
      <g clipPath="url(#cover-window)">
        <path d="M103 78h239v186H103z" fill="#dcf1ed" />
        <circle cx="266" cy="136" r="34" fill="#f5a256" />
        <path d="M98 204 177 131 229 182 254 161 351 234V276H98Z" fill="#86cabd" />
        <path d="m98 206 58-47 72 69 91-81 32 23v110H98Z" fill="#238078" />
        <path d="m98 238 59-52 47 48 43-38 97 65v24H98Z" fill="#064d4a" />
        <path d="M105 263q114-64 237-76v80H103Z" fill="#173d40" />
        <path d="M294 212q-63 11-36 17t-28 12-63 24" fill="none" stroke="#dcf1ed" strokeWidth="3" />
      </g>
      <path d="M107 288h147m-147 18h94" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="6" />
      <circle cx="329" cy="297" r="12" fill="#f5a256" />
    </svg>
  )
}
