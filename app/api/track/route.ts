import { type NextRequest } from "next/server"
import { readSessionValue, SESSION_COOKIE } from "@/lib/admin-auth"
import { LANGS, type Lang } from "@/lib/i18n"
import { getModKey, isListedMod } from "@/lib/mods"
import { getModsSafe } from "@/lib/mods-server"
import { siteUrl } from "@/lib/site"
import { record, statsEnabled, type Increment } from "@/lib/stats"

const PAGES = ["home", "mods", "mod", "developers", "developer", "other"]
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

async function toIncrement(event: Record<string, unknown>): Promise<Increment | null> {
  switch (event.type) {
    case "pv": {
      if (typeof event.page !== "string" || !PAGES.includes(event.page) || !isLang(event.lang)) return null
      const day: Record<string, number> = { pv: 1, [`page:${event.page}`]: 1 }
      if (event.newVisitor === true) Object.assign(day, { uv: 1, [`lang:${event.lang}`]: 1 })
      const mod = event.page === "mod" ? await modKeyOf(event.mod) : null
      return { day, mod: mod ? { kind: "view", key: mod } : undefined }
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
    case "lang":
      return isLang(event.lang) ? { day: { [`setlang:${event.lang}`]: 1 } } : null
    case "search": {
      const q = typeof event.q === "string" ? event.q.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ") : ""
      return q.length >= 2 && q.length <= 40 ? { day: { search: 1 }, search: q } : null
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
        const increment = await toIncrement(JSON.parse(text))
        if (increment) await record(increment)
      } catch {
        // Not JSON: ignored
      }
    }
  }
  return new Response(null, { status: 204 })
}
