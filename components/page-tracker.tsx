"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { isNewVisitorToday, track, trackOnce, visitEntry } from "@/lib/track"
import { getLang } from "@/lib/use-lang"

function pageOf(pathname: string): { page: string; mod?: string } | null {
  if (pathname === "/") return { page: "home" }
  if (pathname.startsWith("/admin")) return null
  const [, section, key] = pathname.split("/")
  if (section === "mods") return key ? { page: "mod", mod: safeDecode(key) } : { page: "mods" }
  if (section === "developers") return { page: key ? "developer" : "developers" }
  return { page: "other" }
}

const safeDecode = (value: string) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

// Clicks on marked buttons (data-track="name") and on links to other sites, anywhere on the page
function onClick(event: MouseEvent) {
  if (event.type === "auxclick" && event.button !== 1) return
  const target = event.target instanceof Element ? event.target : null
  if (!target) return
  const page = pageOf(location.pathname)
  if (!page) return

  const marked = target.closest<HTMLElement>("[data-track]")
  // Dropdowns open on pointerdown, and the click that follows doesn't reach them
  const isSelect = marked?.getAttribute("role") === "combobox"
  if (marked?.dataset.track) {
    if (isSelect === (event.type === "pointerdown")) track({ type: "click", name: marked.dataset.track, mod: page.mod })
    return
  }
  if (event.type === "pointerdown") return
  const link = target.closest<HTMLAnchorElement>("a[href]")
  if (!link) return
  let url: URL
  try {
    url = new URL(link.href, location.href)
  } catch {
    return
  }
  if (!/^https?:$/.test(url.protocol) || url.host === location.host) return
  const area = target.closest<HTMLElement>("[data-track-area]")?.dataset.trackArea ?? page.page
  track({ type: "ext", host: url.hostname, area, mod: page.mod })
}

// Counts a page view for each address a tab shows (lib/track.ts), with the visitor's site language, and
// the clicks above
export function PageTracker() {
  const pathname = usePathname()
  useEffect(() => {
    const page = pageOf(pathname)
    if (!page) return
    trackOnce(`pv:${pathname}`, { type: "pv", ...page, lang: getLang(), newVisitor: isNewVisitorToday(), ...visitEntry() })
  }, [pathname])

  useEffect(() => {
    const events = ["click", "auxclick", "pointerdown"] as const
    events.forEach((type) => document.addEventListener(type, onClick, true))
    return () => events.forEach((type) => document.removeEventListener(type, onClick, true))
  }, [])
  return null
}
