"use client"

import { useCallback, useState } from "react"

// Tracks whether an <img> failed to load. onError alone misses images that already failed before
// hydration (server-rendered pages), so the ref also checks the image's state when React attaches. The failure
// belongs to `src`: another image shown in the same place (another version of a mod) gets its own try.
export function useImageFallback(src = "") {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const ref = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0 && img.currentSrc) setFailedSrc(src)
  }, [src])
  const onError = useCallback(() => setFailedSrc(src), [src])
  return { failed: failedSrc === src, ref, onError }
}
