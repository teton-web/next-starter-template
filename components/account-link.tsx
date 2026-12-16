import type { ComponentProps } from "react"

/** A document navigation clears public telemetry when entering an account route. */
export function AccountLink({ href, ...props }: ComponentProps<"a"> & { href: "/login" | "/admin" }) {
  return <a {...props} href={href} />
}
