// Server-only: the mod list as pages and API routes get it (lib/mods.ts is also used in the browser)
import { getDiscordNicknames, isDiscordId } from "@/lib/discord-users"
import { fetchModlistMods, mergeModlist } from "@/lib/modlist"
import { fetchModsFromUpstream, getModDevelopers, isListedMod, type Mod } from "@/lib/mods"

// The bot only knows handles: people without a modlist.org nickname get the one they set on Discord
async function addDiscordNicknames(mods: Mod[]): Promise<Mod[]> {
  const ids = mods.flatMap(getModDevelopers).filter((dev) => !dev.displayName && isDiscordId(dev.user))
  const names = await getDiscordNicknames(ids.map((dev) => dev.user!))
  if (names.size === 0) return mods
  return mods.map((mod) => {
    const nickname = (dev: Mod | NonNullable<Mod["developers"]>[number]) =>
      dev.displayName || (dev.user && names.get(dev.user)) || undefined
    return {
      ...mod,
      displayName: nickname(mod),
      developers: mod.developers?.map((dev) => ({ ...dev, displayName: nickname(dev) })),
    }
  })
}

// Both listings as one. The bot's list is required (without it most pages would be missing); modlist.org
// failing leaves its mods out until the next refresh.
export async function fetchAllMods(): Promise<Mod[]> {
  const [bot, modlist] = await Promise.all([
    fetchModsFromUpstream(),
    fetchModlistMods().catch((error) => {
      console.error("modlist.org fetch error:", error)
      return []
    }),
  ])
  return addDiscordNicknames(mergeModlist(bot, modlist, isListedMod))
}

// For server-rendered pages: never fail the render, the client refetches if this comes back empty
export async function getModsSafe(): Promise<Mod[]> {
  try {
    return await fetchAllMods()
  } catch (error) {
    console.error("Mods fetch error:", error)
    return []
  }
}
