import type { MetadataRoute } from "next"
import { siteIdentity } from "@/lib/site-identity"

export default function manifest(): MetadataRoute.Manifest {
  const site = siteIdentity()
  return {
    name: site.name, short_name: site.name, description: site.description, lang: site.locale,
    start_url: "/", display: "standalone", background_color: "#ffffff", theme_color: "#000000",
    icons: [
      { src: site.icon, sizes: site.icon.endsWith(".svg") ? "any" : "192x192", purpose: "any" },
      { src: site.appleIcon, sizes: "180x180", purpose: "any" },
      ...(site.icon === "/icon-192.png" ? [{ src: "/icon-512.png", sizes: "512x512", type: "image/png" }] : []),
    ],
  }
}
