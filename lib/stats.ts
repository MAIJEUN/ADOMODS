// Server-only: the site's own usage counts (app/api/track, the translate route, the admin page), kept in
// Upstash Redis from the Vercel Marketplace. Only counts are stored: no IPs, cookies or user IDs.
//
// Keys (dates are Korean dates, YYYY-MM-DD):
//   st:day:<date>         hash of daily totals: pv, uv, dl, src, page:<page>, lang:<lang> (visitors' site
//                         language), setlang:<lang>, tr:<lang>, trnew (translations the model made), fav+, fav-
//   st:<kind>:<date>      hash of mod page key -> count, for kind view | dl | src | tr | fav (net)
//   st:q:<date>           hash of search term -> count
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

export type ModKind = "view" | "dl" | "src" | "tr" | "fav"

export interface Increment {
  day?: Record<string, number>
  mod?: { kind: ModKind; key: string; by?: number }
  search?: string
  favAll?: { key: string; by: number }
}

// Never fails the caller: counting is best effort
export async function record(increment: Increment): Promise<void> {
  if (!statsEnabled()) return
  const date = dateKey()
  const commands: Command[] = []
  for (const [field, by] of Object.entries(increment.day ?? {})) commands.push(["HINCRBY", `st:day:${date}`, field, by])
  if (increment.mod) commands.push(["HINCRBY", `st:${increment.mod.kind}:${date}`, increment.mod.key, increment.mod.by ?? 1])
  if (increment.search) commands.push(["HINCRBY", `st:q:${date}`, increment.search, 1])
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

const MOD_KINDS: ModKind[] = ["view", "dl", "src", "tr", "fav"]

// The last `days` days (today included), summed, plus each day's totals for charts
export async function readStats(days: number) {
  const dates = Array.from({ length: days }, (_, i) => dateKey(Date.now() - (days - 1 - i) * 86_400_000))
  const commands: Command[] = [
    ...dates.map((date) => ["HGETALL", `st:day:${date}`]),
    ...MOD_KINDS.flatMap((kind) => dates.map((date) => ["HGETALL", `st:${kind}:${date}`])),
    ...dates.map((date) => ["HGETALL", `st:q:${date}`]),
    ["HGETALL", "st:fav:all"],
  ]
  const results = (await pipeline(commands)).map(toCounts)
  let at = 0
  const take = () => results.slice(at, (at += dates.length))

  const daily = take()
  const mods = Object.fromEntries(MOD_KINDS.map((kind) => [kind, take().reduce(add, {})])) as Record<ModKind, Record<string, number>>
  const searches = take().reduce(add, {})
  const favAll = results[at]
  return {
    dates,
    daily,
    totals: daily.reduce((sum, day) => add(sum, day), {} as Record<string, number>),
    mods,
    searches,
    favAll,
  }
}

export type StatsData = Awaited<ReturnType<typeof readStats>>
