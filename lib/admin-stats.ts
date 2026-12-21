// Server-only: the numbers on the admin page (app/admin/page.tsx)
import { discordLookupEnabled, isDiscordId } from "@/lib/discord-users"
import {
  getDevelopers,
  getModDevelopers,
  getModHref,
  getModKey,
  getModVersions,
  isListedMod,
  MODS_API_URL,
  normalizeMods,
  showsModlistData,
  type Mod,
} from "@/lib/mods"
import { getModsSafe } from "@/lib/mods-server"
import { fetchModlistMods, MODLIST_URL, type ModlistMod } from "@/lib/modlist"
import { readStats, statsEnabled } from "@/lib/stats"
import { isTranslationConfigured } from "@/lib/translate"

const DAY = 86_400_000

export interface SourceCheck {
  ok: boolean
  status?: number
  ms: number
  // Mods the source lists right now, against what the site's cached data has
  liveCount?: number
  cachedCount: number
  newest?: number
  error?: string
}

// Asks the source directly, past the hourly cache the pages use
async function check(url: string, read: (data: unknown) => { count?: number; newest?: number }, cachedCount: number) {
  const started = Date.now()
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    })
    const ms = Date.now() - started
    if (!response.ok) return { ok: false, status: response.status, ms, cachedCount } satisfies SourceCheck
    const { count, newest } = read(await response.json())
    return { ok: true, status: response.status, ms, liveCount: count, newest, cachedCount } satisfies SourceCheck
  } catch (error) {
    return { ok: false, ms: Date.now() - started, cachedCount, error: String(error) } satisfies SourceCheck
  }
}

const newestUpload = (mods: Mod[]) => Math.max(0, ...mods.map((mod) => mod.uploadedTimestamp || 0)) || undefined

export async function getAdminStats() {
  const [mods, modlistMods] = await Promise.all([getModsSafe(), fetchModlistMods().catch((): ModlistMod[] => [])])
  const listed = mods.filter(isListedMod)
  const botMods = listed.filter((mod) => !mod.sources || mod.sources.includes("discord"))
  const modlistListed = listed.filter((mod) => mod.modlist)

  const [bot, modlist] = await Promise.all([
    check(
      MODS_API_URL,
      (data) => {
        const live = normalizeMods(data).filter((mod) => mod.version && !mod.hideFromSearch)
        return { count: live.length, newest: newestUpload(live) }
      },
      botMods.length,
    ),
    check(
      `${MODLIST_URL}/api/mods?game=adofai&limit=1&page=1&sortBy=updated`,
      (data) => {
        const { mods: latest, pagination } = data as { mods?: { updatedAt?: string }[]; pagination?: { total?: number } }
        const updated = latest?.[0]?.updatedAt ? Date.parse(latest[0].updatedAt) : NaN
        return { count: pagination?.total, newest: Number.isNaN(updated) ? undefined : updated }
      },
      modlistListed.length,
    ),
  ])

  const now = Date.now()
  const both = listed.filter((mod) => mod.sources?.includes("discord") && mod.sources.includes("modlist"))
  const developers = getDevelopers(mods)

  // People (not teams) by Discord ID: how many have a nickname to show
  const people = new Map<string, boolean>()
  for (const dev of listed.flatMap(getModDevelopers)) {
    if (!isDiscordId(dev.user)) continue
    people.set(dev.user, people.get(dev.user) || !!dev.displayName)
  }
  const withNickname = [...people.values()].filter(Boolean).length

  // Our page for each modlist.org slug
  const bySlug = new Map(listed.filter((mod) => mod.modlist).map((mod) => [mod.modlist!.slug.toLowerCase(), mod]))
  const downloads = modlistMods
    .map((raw) => ({ raw, mod: bySlug.get(raw.slug.toLowerCase()) }))
    .sort((a, b) => (b.raw.downloads ?? 0) - (a.raw.downloads ?? 0))
    .map(({ raw, mod }) => ({
      name: mod?.name ?? raw.name,
      href: mod ? getModHref(mod) : `${MODLIST_URL}/mods/${encodeURIComponent(raw.slug)}`,
      downloads: raw.downloads ?? 0,
      featured: !!raw.isFeatured,
    }))

  // Mods other mods need
  const needed = new Map<string, { name: string; href: string; external: boolean; count: number }>()
  for (const mod of listed) {
    for (const dep of mod.modlist?.dependencies ?? []) {
      const entry = needed.get(dep.href) ?? { name: dep.name, href: dep.href, external: !!dep.external, count: 0 }
      entry.count++
      needed.set(dep.href, entry)
    }
  }

  // Uploads (every version) per month, last 12 months
  const months: { label: string; count: number }[] = []
  const start = new Date(new Date(now).getFullYear(), new Date(now).getMonth() - 11, 1)
  for (let i = 0; i < 12; i++) {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1)
    months.push({ label: `${d.getFullYear()}.${d.getMonth() + 1}`, count: 0 })
  }
  for (const mod of listed) {
    for (const v of getModVersions(mod)) {
      if (!v.uploadedTimestamp) continue
      const d = new Date(v.uploadedTimestamp)
      const index = (d.getFullYear() - start.getFullYear()) * 12 + d.getMonth() - start.getMonth()
      if (index >= 0 && index < 12) months[index].count++
    }
  }

  return {
    generatedAt: now,
    totals: {
      listed: listed.length,
      unlisted: mods.length - listed.length,
      discordOnly: listed.filter((mod) => !mod.modlist).length,
      modlistOnly: listed.filter((mod) => mod.sources && !mod.sources.includes("discord")).length,
      both: both.length,
      shownWithModlist: both.filter(showsModlistData).length,
      developers: developers.filter((dev) => !dev.isTeam).length,
      teams: developers.filter((dev) => dev.isTeam).length,
      updated7: listed.filter((mod) => (mod.uploadedTimestamp ?? 0) > now - 7 * DAY).length,
      updated30: listed.filter((mod) => (mod.uploadedTimestamp ?? 0) > now - 30 * DAY).length,
      versions: listed.reduce((sum, mod) => sum + getModVersions(mod).length, 0),
      modlistDownloads: modlistMods.reduce((sum, mod) => sum + (mod.downloads ?? 0), 0),
    },
    recent: [...listed]
      .sort((a, b) => (b.uploadedTimestamp ?? 0) - (a.uploadedTimestamp ?? 0))
      .slice(0, 10)
      .map((mod) => ({
        name: mod.name,
        href: getModHref(mod),
        version: mod.version,
        uploaded: mod.uploadedTimestamp,
        source: showsModlistData(mod) ? "modlist" : "ADOFAI.gg",
      })),
    downloads: downloads.slice(0, 15),
    topDevelopers: [...developers]
      .sort((a, b) => b.modCount - a.modCount || (b.latestUpload ?? 0) - (a.latestUpload ?? 0))
      .slice(0, 10)
      .map((dev) => ({ name: dev.displayName, href: dev.href, mods: dev.modCount, isTeam: dev.isTeam })),
    needed: [...needed.values()].sort((a, b) => b.count - a.count).slice(0, 10),
    months,
    health: {
      bot,
      modlist,
      discord: { enabled: discordLookupEnabled(), people: people.size, withNickname },
      translation: isTranslationConfigured(),
      counting: statsEnabled(),
      deployment: {
        env: process.env.VERCEL_ENV ?? "local",
        commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
        message: process.env.VERCEL_GIT_COMMIT_MESSAGE?.split("\n")[0],
        region: process.env.VERCEL_REGION,
      },
    },
  }
}

export type AdminStats = Awaited<ReturnType<typeof getAdminStats>>

// The site's own counts (lib/stats.ts) over the last `days` days, with mod names and links
export async function getSiteStats(days: number, timeZone: string) {
  if (!statsEnabled()) return { enabled: false as const }
  try {
    const [data, mods] = await Promise.all([readStats(days, timeZone), getModsSafe()])
    const byKey = new Map(mods.filter(isListedMod).map((mod) => [getModKey(mod), mod]))
    const modRow = (key: string) => {
      const mod = byKey.get(key)
      return { key, name: mod?.name ?? key, href: mod ? getModHref(mod) : null }
    }
    const prefixed = (prefix: string) =>
      Object.entries(data.totals)
        .filter(([field]) => field.startsWith(prefix))
        .map(([field, count]) => ({ key: field.slice(prefix.length), count }))
        .filter((row) => row.count > 0)
        .sort((a, b) => b.count - a.count)

    const ranked = (counts: Record<string, number>) =>
      Object.entries(counts)
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([key, count]) => ({ key, count }))

    const keys = new Set([...Object.keys(data.mods.view), ...Object.keys(data.mods.dl), ...Object.keys(data.mods.fav)])
    const interest = [...keys]
      .map((key) => ({
        ...modRow(key),
        views: data.mods.view[key] ?? 0,
        downloads: data.mods.dl[key] ?? 0,
        sources: data.mods.src[key] ?? 0,
        translations: data.mods.tr[key] ?? 0,
        external: data.mods.ext[key] ?? 0,
        favorites: data.mods.fav[key] ?? 0,
      }))
      .sort((a, b) => b.views + b.downloads - (a.views + a.downloads))

    return {
      enabled: true as const,
      days,
      totals: {
        visitors: data.totals.uv ?? 0,
        pageViews: data.totals.pv ?? 0,
        downloads: data.totals.dl ?? 0,
        translations: prefixed("tr:").reduce((sum, row) => sum + row.count, 0),
        freshTranslations: data.totals.trnew ?? 0,
        favoritesAdded: data.totals["fav+"] ?? 0,
        favoritesRemoved: data.totals["fav-"] ?? 0,
        searches: data.totals.search ?? 0,
        emptySearches: data.totals.searchnone ?? 0,
        visits: data.totals.visits ?? 0,
      },
      daily: data.dates.map((date, i) => ({ date, visitors: data.daily[i].uv ?? 0, pageViews: data.daily[i].pv ?? 0 })),
      visitorLangs: prefixed("lang:"),
      translationLangs: prefixed("tr:"),
      chosenLangs: prefixed("setlang:"),
      pages: prefixed("page:"),
      interest: interest.slice(0, 20),
      favorites: Object.entries(data.favAll)
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([key, count]) => ({ ...modRow(key), count })),
      clicks: ranked(data.clicks),
      hosts: ranked(data.hosts),
      areas: ranked(data.areas),
      externalClicks: data.totals.ext ?? 0,
      referrers: ranked(data.referrers)
        .slice(0, 20)
        .map((row) => {
          // Our pages this site sent people to: "mod:<key>" or a page kind
          const landings = ranked(data.referrerLandings)
            .filter((entry) => entry.key.startsWith(`${row.key}\t`))
            .slice(0, 10)
            .map((entry) => {
              const page = entry.key.slice(row.key.length + 1)
              return page.startsWith("mod:") ? { ...modRow(page.slice(4)), page: "mod", count: entry.count } : { key: page, page, count: entry.count }
            })
          const paths = ranked(data.referrerPaths)
            .filter((entry) => entry.key.startsWith(`${row.key}/`))
            .slice(0, 10)
            .map((entry) => ({ path: entry.key.slice(row.key.length), url: `https://${entry.key}`, count: entry.count }))
          return { ...row, landings, paths }
        }),
      emptySearches: ranked(data.emptySearches).slice(0, 15),
      byHour: data.byHour,
      devices: prefixed("device:"),
      os: prefixed("os:"),
      browsers: prefixed("browser:"),
      countries: prefixed("country:").slice(0, 12),
      entries: prefixed("entry:"),
      searches: Object.entries(data.searches)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([q, count]) => ({ q, count })),
    }
  } catch (error) {
    return { enabled: true as const, error: String(error) }
  }
}

export type SiteStats = Awaited<ReturnType<typeof getSiteStats>>
