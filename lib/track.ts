// Browser side of the site's own usage counts (lib/stats.ts): anonymous events sent to /api/track. Off
// until the counting store is connected (NEXT_PUBLIC_STATS_ENABLED is set at build time, next.config.mjs).
import type { Lang } from "@/lib/i18n"

const ENABLED = process.env.NEXT_PUBLIC_STATS_ENABLED === "1"

export type TrackEvent =
  | { type: "pv"; page: string; lang: Lang; mod?: string; newVisitor?: boolean }
  | { type: "dl"; mod: string }
  | { type: "src"; mod: string }
  | { type: "fav"; mod: string; on: boolean }
  | { type: "lang"; lang: Lang }
  | { type: "search"; q: string }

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

// True the first time this browser shows up on a given (Korean) day
export function isNewVisitorToday() {
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
  try {
    if (localStorage.getItem("adomods-visited") === today) return false
    localStorage.setItem("adomods-visited", today)
  } catch {
    // Storage blocked: count as new
  }
  return true
}
