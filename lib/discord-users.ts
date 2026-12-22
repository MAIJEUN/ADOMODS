import { unstable_cache } from "next/cache"

// Discord's user API (needs DISCORD_BOT_TOKEN): current avatars, and nicknames for people the bot only
// knows by handle. Each user is asked at most once a day, one request at a time, and not at all while
// Discord says to wait: several pages render at once (during a build especially) and all want the same users.

export interface DiscordUser {
  avatar: string | null
  // The display name they set, if any
  globalName: string | null
}

export const discordLookupEnabled = () => !!process.env.DISCORD_BOT_TOKEN

export const isDiscordId = (id: string | undefined): id is string => !!id && /^\d{15,21}$/.test(id)

class RateLimited extends Error {
  constructor() {
    super("Discord users API is rate limited")
  }
}

// When Discord said to wait until (this server instance only)
let blockedUntil = 0
const blockFor = (seconds: number) => {
  blockedUntil = Math.max(blockedUntil, Date.now() + Math.min(Math.max(seconds, 0.5), 600) * 1000)
}

const lookup = (id: string) =>
  unstable_cache(
    async (): Promise<DiscordUser | null> => {
      // Only reached on a cache miss; cached users are still answered while waiting
      if (Date.now() < blockedUntil) throw new RateLimited()
      const response = await fetch(`https://discord.com/api/v10/users/${id}`, {
        headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
        signal: AbortSignal.timeout(5_000),
      })
      if (response.status === 429) {
        blockFor(Number(response.headers.get("retry-after")) || 5)
        throw new RateLimited()
      }
      // Out of requests for now: the next ones wait until the bucket resets
      if (response.headers.get("x-ratelimit-remaining") === "0") {
        blockFor(Number(response.headers.get("x-ratelimit-reset-after")) || 1)
      }
      // A deleted account: remembered as gone
      if (response.status === 404) return null
      // Not cached: an outage shouldn't stick for a day
      if (!response.ok) throw new Error(`Discord users API returned ${response.status}`)
      const user = (await response.json()) as { avatar?: string | null; global_name?: string | null }
      return { avatar: user.avatar ?? null, globalName: user.global_name?.trim() || null }
    },
    ["discord-user", id],
    { revalidate: 86400 },
  )()

// Callers asking for the same user at the same time share one lookup
const inFlight = new Map<string, Promise<DiscordUser | null>>()

export function getDiscordUser(id: string): Promise<DiscordUser | null> {
  let pending = inFlight.get(id)
  if (!pending) {
    pending = lookup(id).finally(() => inFlight.delete(id))
    inFlight.set(id, pending)
  }
  return pending
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// For someone waiting on the answer: a page with many outdated avatars asks for all of them at once, more than
// Discord answers in one go. Waits as Discord asks and tries again, up to a limit.
const PATIENCE_MS = 15_000
export async function getDiscordUserPatiently(id: string): Promise<DiscordUser | null> {
  const deadline = Date.now() + PATIENCE_MS
  for (;;) {
    try {
      return await getDiscordUser(id)
    } catch (error) {
      // Not all at the same moment again
      const wait = Math.max(blockedUntil - Date.now(), 0) + 100 + Math.random() * 400
      if (!(error instanceof RateLimited) || Date.now() + wait > deadline) throw error
      await sleep(wait)
    }
  }
}

// Nicknames for these users, skipping any that can't be looked up now (they're tried again on a later
// render). One at a time; a short wait asked by Discord is waited out, a long one skips the rest.
export async function getDiscordNicknames(ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  if (!discordLookupEnabled()) return names
  let skipped = 0
  let failed: unknown
  for (const id of new Set(ids.filter(isDiscordId))) {
    const wait = blockedUntil - Date.now()
    if (wait > 0 && wait <= 2_000) await sleep(wait)
    try {
      const user = await getDiscordUser(id)
      if (user?.globalName) names.set(id, user.globalName)
    } catch (error) {
      skipped++
      if (!(error instanceof RateLimited)) failed = error
    }
  }
  // One line per list, not one per user
  if (skipped > 0) {
    console.warn(
      `Discord nicknames: ${skipped} user(s) skipped for now` +
        (failed ? ` (${failed instanceof Error ? failed.message : String(failed)})` : " (rate limited)"),
    )
  }
  return names
}
