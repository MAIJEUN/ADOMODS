// Browser side of the site's own usage counts (lib/stats.ts): anonymous events sent to /api/track. Off
// until the counting store is connected (NEXT_PUBLIC_STATS_ENABLED is set at build time, next.config.mjs).
import type { Lang } from "@/lib/i18n"

const ENABLED = process.env.NEXT_PUBLIC_STATS_ENABLED === "1"

export type TrackEvent =
  // entry: the first page of this tab's visit; ref: the other site that sent the visitor there, refPath: the
  // page on it, when the browser says (most sites only let the browser send their domain)
  | {
      type: "pv"
      page: string
      lang: Lang
      mod?: string
      newVisitor?: boolean
      entry?: boolean
      ref?: string
      refPath?: string
    }
  | { type: "dl"; mod: string }
  | { type: "src"; mod: string }
  | { type: "fav"; mod: string; on: boolean }
  | { type: "lang"; lang: Lang }
  | { type: "search"; q: string; found?: boolean }
  // A button or select marked with data-track
  | { type: "click"; name: string; mod?: string }
  // A link to another site, with where on the page it was (data-track-area, else the kind of page)
  | { type: "ext"; host: string; area: string; mod?: string }

export function track(event: TrackEvent) {
  if (!ENABLED || typeof window === "undefined") return
  const body = JSON.stringify(event)
  try {
    // Survives the page being left (a download opens a new tab, a link navigates away)
    if (navigator.sendBeacon?.("/api/track", new Blob([body], { type: "text/plain" }))) return
  } catch {
    // Fall through
  }
  fetch("/api/track", { method: "POST", body, keepalive: true }).catch(() => {})
}

// Once per tab for the same thing (a page, a mod's download), so reloads and double clicks count once
export function trackOnce(key: string, event: TrackEvent) {
  try {
    const seen = `adomods-tracked:${key}`
    if (sessionStorage.getItem(seen)) return
    sessionStorage.setItem(seen, "1")
  } catch {
    // Storage blocked: count it anyway
  }
  track(event)
}

// The first page this tab shows on the site, with the site that linked to it ("" when typed in or bookmarked)
export function visitEntry(): { entry: boolean; ref?: string; refPath?: string } {
  try {
    if (sessionStorage.getItem("adomods-visit")) return { entry: false }
    sessionStorage.setItem("adomods-visit", "1")
  } catch {
    return { entry: false }
  }
  let ref = ""
  let refPath: string | undefined
  try {
    const from = document.referrer ? new URL(document.referrer) : null
    if (from && from.host !== location.host) {
      ref = from.hostname
      // The path only (no query, which can hold search terms or personal details)
      if (from.pathname.length > 1) refPath = from.pathname.slice(0, 120)
    }
  } catch {
    // Unreadable referrer: counted as direct
  }
  return { entry: true, ref, refPath }
}

// True the first time this browser shows up on a given day (the visitor's own)
export function isNewVisitorToday() {
  const now = new Date()
  const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
  try {
    if (localStorage.getItem("adomods-visited") === today) return false
    localStorage.setItem("adomods-visited", today)
  } catch {
    // Storage blocked: count as new
  }
  return true
}
