"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { isNewVisitorToday, trackOnce } from "@/lib/track"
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

// Counts a page view for each address a tab shows (lib/track.ts), with the visitor's site language
export function PageTracker() {
  const pathname = usePathname()
  useEffect(() => {
    const page = pageOf(pathname)
    if (!page) return
    trackOnce(`pv:${pathname}`, { type: "pv", ...page, lang: getLang(), newVisitor: isNewVisitorToday() })
  }, [pathname])
  return null
}
