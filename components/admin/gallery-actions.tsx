"use client"

import { useRef, useState } from "react"
import { formFailure, requestJson } from "@/lib/api/client"

export function editGallery(url: string, method: "POST" | "PATCH" | "DELETE", data?: object) {
  return requestJson(url, {
    method,
    ...(data && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
  })
}

export function useGalleryAction() {
  const lock = useRef(false)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  async function run(success: string, action: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setMessage("")
    setError("")
    try {
      await action()
      setMessage(success)
    } catch (reason) {
      setError(formFailure(reason).message)
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  const feedback = <>
    <p role="status" className="text-sm empty:hidden">{pending ? "Saving…" : message}</p>
    <p role="alert" className="text-sm text-destructive empty:hidden">{error}</p>
  </>
  return { run, pending, feedback }
}
