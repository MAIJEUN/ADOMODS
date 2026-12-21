import { type NextRequest } from "next/server"
import { readSessionValue, SESSION_COOKIE } from "@/lib/admin-auth"
import { LANGS, type Lang } from "@/lib/i18n"
import { getModKey, isListedMod } from "@/lib/mods"
import { getModsSafe } from "@/lib/mods-server"
import { siteUrl } from "@/lib/site"
import { record, statsEnabled, type Increment } from "@/lib/stats"

const PAGES = ["home", "mods", "mod", "developers", "developer", "other"]
// data-track names and data-track-area values used on the site's pages
const CLICKS = new Set([
  "copy-link", "copy-discord-handle", "info-tab", "translate", "branch", "version-select", "version-latest",
  "source-picker", "search-clear", "filter-favorites", "filter-source", "filter-developer", "filter-developer-clear",
  "filter-reset", "sort", "dev-sort", "scroll-top", "back", "scroll-arrow",
])
const AREAS = new Set([...PAGES, "description", "changelog", "detail-links", "download", "download-picker", "footer", "info-tab"])
const HOST = /^(?=.{1,100}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/
const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly|curl|wget|python|axios/i

// Mod page keys, so only real mods get counted (refreshed every 10 minutes)
let modKeys: { at: number; keys: Set<string> } | null = null
async function modKeyOf(key: unknown): Promise<string | null> {
  if (typeof key !== "string" || key.length > 200) return null
  if (!modKeys || Date.now() - modKeys.at > 600_000) {
    const mods = await getModsSafe()
    if (mods.length > 0) modKeys = { at: Date.now(), keys: new Set(mods.filter(isListedMod).map(getModKey)) }
  }
  return modKeys?.keys.has(key) ? key : null
}

const isLang = (lang: unknown): lang is Lang => LANGS.includes(lang as Lang)

// Events per client per minute (this server instance only)
const recent = new Map<string, { count: number; until: number }>()
function tooMany(client: string) {
  const now = Date.now()
  const entry = recent.get(client)
  if (!entry || entry.until < now) {
    if (recent.size > 10_000) recent.clear()
    recent.set(client, { count: 1, until: now + 60_000 })
    return false
  }
  return ++entry.count > 60
}

// Real visits only: the production site's own pages, not bots, previews or the admin themselves
function countable(request: NextRequest) {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return false
  if (process.env.VERCEL_ENV === "production" && request.headers.get("host") !== new URL(siteUrl).host) return false
  const site = request.headers.get("sec-fetch-site")
  if (site && site !== "same-origin") return false
  if (BOTS.test(request.headers.get("user-agent") ?? "")) return false
  if (readSessionValue(request.cookies.get(SESSION_COOKIE)?.value)) return false
  const client = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown"
  return !tooMany(client)
}

// What a visitor uses, from the browser's user agent: device type, OS and browser
function deviceOf(ua: string) {
  const device = /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "mobile" : "desktop"
  const os = /iPhone|iPad|iPod/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /CrOS/.test(ua)
          ? "ChromeOS"
          : /Mac OS X|Macintosh/.test(ua)
            ? "macOS"
            : /Linux/.test(ua)
              ? "Linux"
              : "other"
  const browser = /Whale\//.test(ua)
    ? "Whale"
    : /SamsungBrowser/.test(ua)
      ? "Samsung Internet"
      : /Edg(A|iOS)?\//.test(ua)
        ? "Edge"
        : /OPR\/|Opera/.test(ua)
          ? "Opera"
          : /Firefox|FxiOS/.test(ua)
            ? "Firefox"
            : /Chrome|CriOS/.test(ua)
              ? "Chrome"
              : /Safari/.test(ua)
                ? "Safari"
                : "other"
  return { device, os, browser }
}

const hostOf = (value: unknown) => {
  const host = typeof value === "string" ? value.toLowerCase().replace(/^www\./, "") : ""
  return HOST.test(host) ? host : null
}

async function toIncrement(event: Record<string, unknown>, request: NextRequest): Promise<Increment | null> {
  switch (event.type) {
    case "pv": {
      if (typeof event.page !== "string" || !PAGES.includes(event.page) || !isLang(event.lang)) return null
      const day: Record<string, number> = { pv: 1, [`page:${event.page}`]: 1 }
      const other: Increment["other"] = []
      // Once per visitor a day: who they are, roughly
      if (event.newVisitor === true) {
        const { device, os, browser } = deviceOf(request.headers.get("user-agent") ?? "")
        const country = request.headers.get("x-vercel-ip-country")?.toUpperCase()
        Object.assign(day, {
          uv: 1,
          [`lang:${event.lang}`]: 1,
          [`device:${device}`]: 1,
          [`os:${os}`]: 1,
          [`browser:${browser}`]: 1,
          [`country:${country && /^[A-Z]{2}$/.test(country) ? country : "??"}`]: 1,
        })
      }
      // Once per visit: where it started and what sent them
      if (event.entry === true) {
        day[`entry:${event.page}`] = 1
        day.visits = 1
        const ref = hostOf(event.ref) ?? "(direct)"
        other.push(["ref", ref])
        // Which of our pages each site sent people to, and the page on that site when the browser said
        const mod = event.page === "mod" ? await modKeyOf(event.mod) : null
        other.push(["refland", `${ref}\t${mod ? `mod:${mod}` : event.page}`])
        if (ref !== "(direct)" && typeof event.refPath === "string" && /^\/[\w\-./~%@:+,;=!*'()]{1,119}$/.test(event.refPath)) {
          other.push(["refpath", `${ref}${event.refPath}`])
        }
      }
      const mod = event.page === "mod" ? await modKeyOf(event.mod) : null
      return { day, other, mod: mod ? { kind: "view", key: mod } : undefined }
    }
    case "dl":
    case "src": {
      const mod = await modKeyOf(event.mod)
      return mod ? { day: { [event.type]: 1 }, mod: { kind: event.type, key: mod } } : null
    }
    case "fav": {
      const mod = await modKeyOf(event.mod)
      if (typeof event.on !== "boolean" || !mod) return null
      const by = event.on ? 1 : -1
      return { day: { [event.on ? "fav+" : "fav-"]: 1 }, mod: { kind: "fav", key: mod, by }, favAll: { key: mod, by } }
    }
    case "click": {
      if (typeof event.name !== "string" || !CLICKS.has(event.name)) return null
      return { other: [["click", event.name]] }
    }
    case "ext": {
      const host = hostOf(event.host)
      if (!host || typeof event.area !== "string" || !AREAS.has(event.area)) return null
      const mod = await modKeyOf(event.mod)
      return {
        day: { ext: 1 },
        other: [
          ["host", host],
          ["extarea", event.area],
        ],
        mod: mod ? { kind: "ext", key: mod } : undefined,
      }
    }
    case "lang":
      return isLang(event.lang) ? { day: { [`setlang:${event.lang}`]: 1 } } : null
    case "search": {
      const q = typeof event.q === "string" ? event.q.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ") : ""
      if (q.length < 2 || q.length > 40) return null
      // Searches that found nothing are also listed on their own
      return event.found === false ? { day: { search: 1, searchnone: 1 }, search: q, other: [["qnone", q]] } : { day: { search: 1 }, search: q }
    }
    default:
      return null
  }
}

// POST /api/track — one anonymous usage event from the site's pages (lib/track.ts)
export async function POST(request: NextRequest) {
  if (statsEnabled() && countable(request)) {
    const text = await request.text().catch(() => "")
    if (text.length <= 2000) {
      try {
        const increment = await toIncrement(JSON.parse(text), request)
        if (increment) await record(increment)
      } catch {
        // Not JSON: ignored
      }
    }
  }
  return new Response(null, { status: 204 })
}
