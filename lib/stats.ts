// Server-only: the site's own usage counts (app/api/track, the translate route, the admin page), kept in
// Upstash Redis from the Vercel Marketplace. Only counts are stored: no IPs, cookies or user IDs.
//
// Keys (dates are Korean dates, YYYY-MM-DD; hours are UTC, YYYY-MM-DDTHH):
//   st:hour:<hour>        hash of hourly totals: pv, uv, dl, src, ext, search, page:<page>, lang:<lang>
//                         (visitors' site language), setlang:<lang>, tr:<lang>, trnew (translations the model
//                         made), fav+, fav-. Hourly so the admin page can show days in the viewer's timezone.
//   st:<kind>:<date>      hash of mod page key -> count, for kind view | dl | src | tr | ext | fav (net)
//   st:q:<date>           hash of search term -> count
//   st:click:<date>       hash of button (data-track name) -> clicks
//   st:host:<date>        hash of linked site's host -> clicks; st:extarea:<date> where on the page they were
//   st:qnone:<date>       searches that found nothing; st:ref:<date> sites visits came from (or "(direct)")
//   st:refland:<date>     "<site>\t<our page>" -> visits: where each site sent people (mod:<key> for a mod page)
//   st:refpath:<date>     "<site><path>" -> visits, for the browsers and sites that send the full address
//   st:fav:all            hash of mod page key -> net favorites since counting began

const url = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
const token = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN

export const statsEnabled = () => !!url() && !!token()

type Command = (string | number)[]

// Upstash's REST pipeline: one request, the commands in order
async function pipeline(commands: Command[]): Promise<unknown[]> {
  if (commands.length === 0) return []
  const response = await fetch(`${url()}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands.map((command) => command.map(String))),
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  })
  if (!response.ok) throw new Error(`Upstash returned ${response.status}`)
  const results = (await response.json()) as { result?: unknown; error?: string }[]
  return results.map((entry) => {
    if (entry.error) throw new Error(`Upstash: ${entry.error}`)
    return entry.result
  })
}

export const dateKey = (time = Date.now()) => new Date(time + 9 * 3_600_000).toISOString().slice(0, 10)
const hourKey = (time = Date.now()) => new Date(time).toISOString().slice(0, 13)

// The calendar date (YYYY-MM-DD) of a moment in a timezone
const dateIn = (timeZone: string) => {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
  return (time: number) => format.format(time)
}

export function validTimeZone(zone: string | undefined): string | null {
  if (!zone || zone.length > 64) return null
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone })
    return zone
  } catch {
    return null
  }
}

export type ModKind = "view" | "dl" | "src" | "tr" | "ext" | "fav"
const OTHER = ["q", "qnone", "click", "host", "extarea", "ref", "refland", "refpath"] as const
type Other = (typeof OTHER)[number]

export interface Increment {
  day?: Record<string, number>
  mod?: { kind: ModKind; key: string; by?: number }
  search?: string
  // Other daily hashes: [which, field]
  other?: [Other, string][]
  favAll?: { key: string; by: number }
}

// Never fails the caller: counting is best effort
export async function record(increment: Increment): Promise<void> {
  if (!statsEnabled()) return
  const date = dateKey()
  const commands: Command[] = []
  const hour = hourKey()
  for (const [field, by] of Object.entries(increment.day ?? {})) commands.push(["HINCRBY", `st:hour:${hour}`, field, by])
  if (increment.mod) commands.push(["HINCRBY", `st:${increment.mod.kind}:${date}`, increment.mod.key, increment.mod.by ?? 1])
  if (increment.search) commands.push(["HINCRBY", `st:q:${date}`, increment.search, 1])
  for (const [which, field] of increment.other ?? []) commands.push(["HINCRBY", `st:${which}:${date}`, field, 1])
  if (increment.favAll) commands.push(["HINCRBY", "st:fav:all", increment.favAll.key, increment.favAll.by])
  try {
    await pipeline(commands)
  } catch (error) {
    console.warn("Stats not recorded:", String(error))
  }
}

const toCounts = (result: unknown): Record<string, number> => {
  const flat = Array.isArray(result) ? (result as string[]) : []
  const counts: Record<string, number> = {}
  for (let i = 0; i + 1 < flat.length; i += 2) counts[flat[i]] = Number(flat[i + 1]) || 0
  return counts
}

const add = (into: Record<string, number>, from: Record<string, number>) => {
  for (const [key, value] of Object.entries(from)) into[key] = (into[key] ?? 0) + value
  return into
}

const MOD_KINDS: ModKind[] = ["view", "dl", "src", "tr", "ext", "fav"]

// The last `days` days in `timeZone` (today included), summed, plus each day's totals for charts. Totals
// follow the timezone's days exactly; the per-mod, search and click lists are kept per Korean day, so at
// other timezones their first and last day are off by the time difference.
export async function readStats(days: number, timeZone: string) {
  const now = Date.now()
  const local = dateIn(timeZone)
  const dates = [...new Set(Array.from({ length: days }, (_, i) => local(now - (days - 1 - i) * 86_400_000)))]
  const index = new Map(dates.map((date, i) => [date, i]))
  const hours: { key: string; day: number }[] = []
  const thisHour = Math.floor(now / 3_600_000) * 3_600_000
  for (let time = thisHour - (days + 1) * 3_600_000 * 24; time <= thisHour; time += 3_600_000) {
    const day = index.get(local(time))
    if (day !== undefined) hours.push({ key: hourKey(time), day })
  }
  const commands: Command[] = [
    ...hours.map((hour) => ["HGETALL", `st:hour:${hour.key}`]),
    ...MOD_KINDS.flatMap((kind) => dates.map((date) => ["HGETALL", `st:${kind}:${date}`])),
    ...OTHER.flatMap((which) => dates.map((date) => ["HGETALL", `st:${which}:${date}`])),
    ["HGETALL", "st:fav:all"],
  ]
  const results = (await pipeline(commands)).map(toCounts)
  const daily = dates.map(() => ({}) as Record<string, number>)
  hours.forEach((hour, i) => add(daily[hour.day], results[i]))
  // Page views by hour of the day in the timezone, over the whole range
  const hourOf = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" })
  const byHour = Array.from({ length: 24 }, () => 0)
  hours.forEach((hour, i) => {
    byHour[Number(hourOf.format(Date.parse(`${hour.key}:00:00Z`))) % 24] += results[i].pv ?? 0
  })
  let at = hours.length
  const take = () => results.slice(at, (at += dates.length))

  const mods = Object.fromEntries(MOD_KINDS.map((kind) => [kind, take().reduce(add, {})])) as Record<ModKind, Record<string, number>>
  const other = Object.fromEntries(OTHER.map((which) => [which, take().reduce(add, {})])) as Record<Other, Record<string, number>>
  const favAll = results[at]
  return {
    dates,
    daily,
    totals: daily.reduce((sum, day) => add(sum, day), {} as Record<string, number>),
    mods,
    searches: other.q,
    clicks: other.click,
    hosts: other.host,
    areas: other.extarea,
    emptySearches: other.qnone,
    referrers: other.ref,
    referrerLandings: other.refland,
    referrerPaths: other.refpath,
    byHour,
    favAll,
  }
}

export type StatsData = Awaited<ReturnType<typeof readStats>>
