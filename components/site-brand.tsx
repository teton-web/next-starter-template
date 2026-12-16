import Image from "next/image"
import { siteIdentity } from "@/lib/site-identity"

export function SiteBrand() {
  const { logo, name } = siteIdentity()
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      {logo && <Image unoptimized src={logo} width={28} height={28} alt="" className="size-7 shrink-0 object-contain" />}
      <span className="[overflow-wrap:anywhere]">{name}</span>
    </span>
  )
}
