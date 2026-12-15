"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { TIMEZONE_COOKIE } from "@/lib/timezone-cookie"

// Tells the server this device's timezone (a cookie the admin page reads), so its times and days follow
// the device; reloads the numbers once when it changes
export function AdminTimezone({ current }: { current: string | null }) {
  const router = useRouter()
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (!zone || zone === current) return
    document.cookie = `${TIMEZONE_COOKIE}=${encodeURIComponent(zone)}; path=/admin; max-age=31536000; samesite=lax`
    router.refresh()
  }, [current, router])
  return null
}
