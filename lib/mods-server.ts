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
// failing leaves its mods out (`complete` is false then).
export async function fetchAllMods(): Promise<{ mods: Mod[]; complete: boolean }> {
  const [bot, modlist] = await Promise.all([
    fetchModsFromUpstream(),
    fetchModlistMods().catch((error) => {
      console.error("modlist.org fetch error:", error)
      return null
    }),
  ])
  return { mods: await addDiscordNicknames(mergeModlist(bot, modlist ?? [], isListedMod)), complete: modlist !== null }
}

const isBuild = process.env.NEXT_PHASE === "phase-production-build"

// For cached list pages. Whatever a page renders is kept for an hour, so when a source is down this throws:
// Next.js then keeps serving the last good page and tries again soon. A build has no earlier page to keep, so
// it takes what there is (the client refetches when that's nothing).
export async function getListPageMods(): Promise<Mod[]> {
  if (isBuild) return getModsSafe()
  const { mods, complete } = await fetchAllMods()
  if (!complete) throw new Error("Not every mod source could be loaded")
  return mods
}

// For anything that can do without the list: empty when it can't be loaded
export async function getModsSafe(): Promise<Mod[]> {
  try {
    return (await fetchAllMods()).mods
  } catch (error) {
    console.error("Mods fetch error:", error)
    return []
  }
}
