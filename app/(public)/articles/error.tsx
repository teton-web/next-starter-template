"use client"

import { Button } from "@/components/ui/button"

export default function ArticleError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-16">
      <h1 className="text-2xl font-semibold">Articles unavailable</h1>
      <p role="alert">We couldn’t load this content. Please try again.</p>
      <Button onClick={reset}>Try again</Button>
    </main>
  )
}
