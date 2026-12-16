"use client"

import { useEffect } from "react"

export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const message = "Discard your unsaved changes?"
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    function follow(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest("a") : null
      if (!link || link.target === "_blank" || event.ctrlKey || event.shiftKey || event.metaKey ||
        link.origin !== location.origin || link.pathname + link.search === location.pathname + location.search) return
      if (!window.confirm(message)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    function traverse(event: Event) {
      if ("navigationType" in event && event.navigationType === "traverse" && event.cancelable && !window.confirm(message)) event.preventDefault()
    }
    window.addEventListener("beforeunload", unload)
    document.addEventListener("click", follow, true)
    const navigation = (window as Window & { navigation?: EventTarget }).navigation
    navigation?.addEventListener("navigate", traverse)
    return () => {
      window.removeEventListener("beforeunload", unload)
      document.removeEventListener("click", follow, true)
      navigation?.removeEventListener("navigate", traverse)
    }
  }, [dirty])
}
