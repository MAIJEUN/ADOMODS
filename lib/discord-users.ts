import { unstable_cache } from "next/cache"

// Discord's user API (needs DISCORD_BOT_TOKEN): current avatars, and nicknames for people the bot only
// knows by handle. Each user is asked at most once a day.

export interface DiscordUser {
  avatar: string | null
  // The display name they set, if any
  globalName: string | null
}

export const discordLookupEnabled = () => !!process.env.DISCORD_BOT_TOKEN

export const isDiscordId = (id: string | undefined): id is string => !!id && /^\d{15,21}$/.test(id)

export const getDiscordUser = (id: string) =>
  unstable_cache(
    async (): Promise<DiscordUser | null> => {
      const response = await fetch(`https://discord.com/api/v10/users/${id}`, {
        headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
        signal: AbortSignal.timeout(5_000),
      })
      // A deleted account: remembered as gone
      if (response.status === 404) return null
      // Not cached: a rate limit or outage shouldn't stick for a day
      if (!response.ok) throw new Error(`Discord users API returned ${response.status}`)
      const user = (await response.json()) as { avatar?: string | null; global_name?: string | null }
      return { avatar: user.avatar ?? null, globalName: user.global_name?.trim() || null }
    },
    ["discord-user", id],
    { revalidate: 86400 },
  )()

// Nicknames for these users, skipping any that can't be looked up; a few at a time to stay clear of
// Discord's rate limits
export async function getDiscordNicknames(ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  if (!discordLookupEnabled()) return names
  const queue = [...new Set(ids.filter(isDiscordId))]
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        const user = await getDiscordUser(id)
        if (user?.globalName) names.set(id, user.globalName)
      } catch (error) {
        console.error("Discord nickname lookup error:", error)
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  return names
}
