import { pageMetadata } from "@/lib/seo"
import type { Metadata } from "next"
import { siteName } from "@/lib/site-visibility"

export const metadata: Metadata = pageMetadata("/privacy", { title: "Privacy", description: "How we collect and use information that you share." })

export default function PrivacyPage() {
  const name = siteName()
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-16">
      <h1 className="text-3xl font-bold">Privacy policy</h1>
      <p>
        {name} collects contact details you submit through this site (such as name, email, and
        message) in order to respond to inquiries. Replace this placeholder with counsel-approved
        policy text before launch.
      </p>
    </main>
  )
}
