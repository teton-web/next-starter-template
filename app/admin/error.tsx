"use client"

import { Button } from "@/components/ui/button"

export default function AdminError({ retry }: { retry: () => void }) {
  return (
    <div className="container mx-auto space-y-3 px-4 py-8">
      <h1 className="text-2xl font-bold">Page unavailable</h1>
      <p role="alert">We couldn’t load this page. Check your connection and try again.</p>
      <Button onClick={retry}>Try again</Button>
    </div>
  )
}
