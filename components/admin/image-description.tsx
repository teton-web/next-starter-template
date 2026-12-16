"use client"

import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { formFailure, requestJson } from "@/lib/api/client"

type ImageDescriptionProps = {
  asset: { id: string; altText: string | null; filename: string }
  onSaved: () => Promise<void>
}

export function ImageDescription({ asset, onSaved }: ImageDescriptionProps) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const altText = String(new FormData(event.currentTarget).get("altText") ?? "").trim()
    setPending(true)
    setError("")
    try {
      await requestJson("/api/admin/media", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: asset.id, altText }),
      })
      setOpen(false)
      await onSaved()
    } catch (failure) {
      setError(formFailure(failure).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={next => {
      if (!pending) {
        setOpen(next)
        setError("")
      }
    }}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Edit alt text</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Image description</DialogTitle>
          <DialogDescription>Updates every use of {asset.filename}. Leave blank for a decorative image.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid min-w-0 gap-4" aria-busy={pending}>
          <label className="grid min-w-0 gap-2 text-sm">Alt text
            <Input name="altText" defaultValue={asset.altText ?? ""} maxLength={180} disabled={pending} />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save description"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
