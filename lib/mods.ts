import type { Lang } from "@/lib/i18n"
import { safeExternalUrl } from "@/lib/image-proxy"

// Overridable for local testing against a mock API
export const MODS_API_URL = process.env.MODS_API_URL || "https://bot.adofai.gg/api/mods/"

export interface Mod {
  _id?: string
  id: string | number
  name: string
  description?: string
  author?: string
  cachedUsername?: string
  version?: string
  thumbnail?: string
  download?: string
  category?: string
  uploadedTimestamp?: number
  user?: string
  guild?: string
  channel?: string
  message?: string
  cachedAvatar?: string
  imageURL?: string
  // Direct file link the bot resolved from `download` (e.g. a GitHub release asset)
  parsedDownload?: string
  // Set by the bot for entries that shouldn't show up in searches
  hideFromSearch?: boolean
  // Every published version of this mod, including the current one
  versions?: ModVersion[]
  // Where the entry comes from: the ADOFAI.gg Discord bot, modlist.org, or both (one entry, see lib/modlist.ts)
  sources?: ModSource[]
  // The source whose data is shown (the one with the newer upload, for a mod on both)
  primary?: ModSource
  // The modlist.org side of the mod
  modlist?: ModlistInfo
  // The page address (/mods/[key]) when it isn't the name: a modlist.org mod named like a different bot mod
  key?: string
  // Uploaded by a team (a modlist.org organization) rather than a person
  isTeam?: boolean
  // modlist.org's developers when its data is shown: the team or author first, then the collaborators
  // (the bot only knows its uploader, which is the mod's own user fields)
  developers?: DeveloperRef[]
  // The nickname a modlist.org user set; the bot only has handles (cachedUsername stays the handle, which
  // developer page addresses use)
  displayName?: string
}

// Who a mod is credited to: the mod's own user fields (its uploader), or one of its modlist.org developers
export type DeveloperRef = Pick<Mod, "user" | "cachedUsername" | "cachedAvatar" | "isTeam" | "displayName">

// The name to show: the nickname where modlist.org gives one, else the handle
export const getDisplayName = (dev: DeveloperRef) => dev.displayName || dev.cachedUsername

export type ModSource = "discord" | "modlist"

export interface ModlistInfo {
  slug: string
  // Latest stable version there, which may be older than the bot's
  version?: string
  uploadedTimestamp?: number
  // One-line summary, shown on cards for mods that are only on modlist.org
  summary?: string
  // Official translations of the summary and description, by site language
  translations?: Partial<Record<Lang, { summary?: string; description?: string }>>
  // Changelog of `version`; older versions' come from /api/mod-version
  changelog?: string
  logo?: string
  sourceUrl?: string
  communityUrl?: string
  team?: { name: string; slug: string }
  // Branch of the current version (the newest upload on any branch, or the default one when the bot's
  // upload is newer); the default branch is where the bot's versions go
  branch?: string
  defaultBranch?: string
  // Branches with published versions, when there's more than one
  // Mods this one needs installed: its page here when listed, else its modlist.org page
  dependencies?: { name: string; href: string; logo?: string; external?: boolean }[]
  // modlist.org branches; `synced` is the branch one also takes newer releases from
  branches?: { id: string; name: string; beta?: boolean; synced?: string }[]
}

export interface ModVersion {
  version: string
  uploadedTimestamp?: number
  // Versions from modlist.org; the others are the bot's
  source?: "modlist"
  // modlist.org branch ID
  branch?: string
}

// Only the fields the UI uses; keeps the API response and the server-rendered page payload small
const MOD_FIELDS = [
  "_id",
  "id",
  "name",
  "description",
  "author",
  "cachedUsername",
  "version",
  "thumbnail",
  "download",
  "category",
  "uploadedTimestamp",
  "user",
  "guild",
  "channel",
  "message",
  "cachedAvatar",
  "imageURL",
  "parsedDownload",
  "hideFromSearch",
  "versions",
] as const satisfies readonly (keyof Mod)[]

// Korean particles that start a line where the bot cut the mod name out of the sentence
// ("OrbitRender는 레벨을…" arrives as "는 레벨을…"). 이/가/에/도 are left out: lines legitimately
// start with them ("이 모드는…").
const STRIPPED_NAME_LINE = /^((?:\s*(?:>|[-*]|#{1,3}|-#)\s+)*)(는|은|을|를|의|와|과|에서|으로|로)(?=\s)/m

// The bot removes the first occurrence of the mod's name from its description; put it back
export const restoreStrippedName = (description: string, name: string) =>
  name ? description.replace(STRIPPED_NAME_LINE, (_, prefix: string, particle: string) => `${prefix}${name}${particle}`) : description

const slimMod = (mod: Mod): Mod => {
  const slim: Record<string, unknown> = {}
  for (const key of MOD_FIELDS) {
    if (mod[key] !== undefined && mod[key] !== null) slim[key] = mod[key]
  }
  if (typeof slim.description === "string" && typeof slim.name === "string") {
    slim.description = restoreStrippedName(slim.description, slim.name)
  }
  return slim as unknown as Mod
}

// The API has returned a bare array as well as { mods } / { data }
export const normalizeMods = (data: unknown): Mod[] => {
  if (Array.isArray(data)) return data
  const obj = data as { mods?: Mod[]; data?: Mod[] } | null | undefined
  return obj?.mods || obj?.data || []
}

// Dates take the timezone from useT(): the server renders in Korean time, and the browser has to start with the
// same text before switching to its own (else React throws the server-rendered page away)
export const formatDate = (timestamp: number | undefined, locale: string, timeZone: string) => {
  if (!timestamp) {
    const unknown: Record<string, string> = { ko: "알 수 없음", zh: "未知", ja: "不明", fr: "Inconnu" }
    return unknown[locale.slice(0, 2)] ?? "Unknown"
  }
  return new Date(timestamp).toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone,
  })
}

// Short date for cards: "11. 17." this year, "2025. 3. 4." for older uploads
export const formatShortDate = (timestamp: number, locale: string, timeZone: string) => {
  const date = new Date(timestamp)
  const yearOf = (d: Date) => d.toLocaleDateString("en-US", { year: "numeric", timeZone })
  const thisYear = yearOf(date) === yearOf(new Date())
  return date.toLocaleDateString(locale, { year: thisYear ? undefined : "numeric", month: "numeric", day: "numeric", timeZone })
}

// Mods shown in lists (mod list, recent row, developer pages and counts): only entries with a
// version and a usable download link. Others are incomplete bot entries.
export const isListedMod = (mod: Mod) => !!mod.version && !!getDownloadUrl(mod) && !mod.hideFromSearch

// The bot's resolved file link when there is one, otherwise the link the author posted
export const getDownloadUrl = (mod: Mod) => safeExternalUrl(mod.parsedDownload) ?? safeExternalUrl(mod.download)

// Versions newest first; falls back to the current version for entries without a history
export function getModVersions(mod: Mod): ModVersion[] {
  const versions = mod.versions?.filter((v) => v?.version) ?? []
  if (mod.version && !versions.some((v) => v.version === mod.version)) {
    versions.push({ version: mod.version, uploadedTimestamp: mod.uploadedTimestamp })
  }
  return [...versions].sort((a, b) => (b.uploadedTimestamp || 0) - (a.uploadedTimestamp || 0))
}

// "1.2.0" as "v1.2.0"; versions that don't start with a number stay as they are
export const formatVersion = (version: string) => (/^\d/.test(version) ? `v${version}` : version)

// Identifier used for favorites
export const getModId = (mod: Mod) => String(mod._id ?? mod.id)

// Mod pages are addressed by name: the bot keys mods by name, it doesn't change with new versions, and
// it reads well in search results
export const getModKey = (mod: Mod) => mod.key ?? mod.name
export const getModHref = (mod: Mod) => `/mods/${encodeURIComponent(getModKey(mod))}`

// The mod a /mods/[key] URL points to: by name, or by the ID older links used. A listed entry wins over a
// hidden one with the same name.
export const findModByKey = (mods: Mod[], key: string) =>
  mods.find((mod) => getModKey(mod) === key && isListedMod(mod)) ??
  mods.find((mod) => getModKey(mod) === key) ??
  mods.find((mod) => getModId(mod) === key)

// Entries from the Discord bot (also when merged with modlist.org); older data has no `sources`
export const isDiscordMod = (mod: Mod) => !mod.sources || mod.sources.includes("discord")
export const isModlistMod = (mod: Mod) => !!mod.modlist
// Whose data the entry shows; it decides how the description is written (Discord or GitHub Markdown)
export const getPrimarySource = (mod: Mod): ModSource => mod.primary ?? (isDiscordMod(mod) ? "discord" : "modlist")
export const showsModlistData = (mod: Mod) => getPrimarySource(mod) === "modlist"

// Card text for a mod shown with modlist.org's data: its summary, in the reader's language when there's an
// official translation. Bot entries show their description.
export const getModSummary = (mod: Mod, lang: Lang) =>
  showsModlistData(mod) ? (mod.modlist?.translations?.[lang]?.summary ?? mod.modlist?.summary) : undefined

const DAY_MS = 24 * 60 * 60 * 1000
export const NEW_MOD_DAYS = 7
export const RECENT_MOD_DAYS = 14
export const isUploadedWithin = (mod: Mod, days: number, now = Date.now()) =>
  !!mod.uploadedTimestamp && now - mod.uploadedTimestamp < days * DAY_MS

export const getDiscordMessageUrl = (mod: Mod) => {
  if (mod.guild && mod.channel && mod.message) {
    return `https://discord.com/channels/${mod.guild}/${mod.channel}/${mod.message}`
  }
  return null
}

// Discord user ID is stable across username changes; fall back to the name for older entries
export const getDeveloperId = (dev: DeveloperRef) => dev.user || dev.cachedUsername || null

// Just the credit fields, when the ref is a whole mod
export const toDeveloperRef = ({ user, cachedUsername, cachedAvatar, isTeam, displayName }: DeveloperRef): DeveloperRef => ({
  user,
  cachedUsername,
  cachedAvatar,
  isTeam,
  displayName,
})

// Everyone a mod is credited to, the uploader (or team) first
export const getModDevelopers = (mod: Mod): DeveloperRef[] => (mod.developers?.length ? mod.developers : [mod])

// What a developer called themselves on their newest mod, with that mod
function developerEntries(mods: Mod[], developerId: string) {
  return mods
    .map((mod) => ({ mod, dev: getModDevelopers(mod).find((dev) => getDeveloperId(dev) === developerId) }))
    .filter((entry): entry is { mod: Mod; dev: DeveloperRef } => !!entry.dev)
    .sort((a, b) => (b.mod.uploadedTimestamp || 0) - (a.mod.uploadedTimestamp || 0))
}

// A developer's name, avatar and whether they're a team, from their newest mod
export function getDeveloperInfo(mods: Mod[], developerId: string) {
  const entries = developerEntries(mods, developerId)
  return {
    name: entries.find((entry) => entry.dev.cachedUsername)?.dev.cachedUsername,
    displayName: entries.find((entry) => entry.dev.displayName)?.dev.displayName,
    avatar: entries.find((entry) => entry.dev.cachedAvatar)?.dev ?? entries[0]?.dev,
    isTeam: !!entries[0]?.dev.isTeam,
  }
}

// Developer pages are addressed by Discord handle (/developers/tjwogud), which reads better and shows up in
// search results. Handles can change, so the page also answers to the user ID and to old handles still on
// older mods, and redirects those to the current handle (app/developers/[id]/page.tsx).
export const developerPath = (key: string) => `/developers/${encodeURIComponent(key)}`

export const getDeveloperHref = (dev: DeveloperRef) => {
  const key = dev.cachedUsername || getDeveloperId(dev)
  return key ? developerPath(key) : null
}

// The developer a /developers/[key] URL points to (by user ID, current or old handle), and the address
// their page should be at: the current handle, or the ID when there's no handle or another developer
// has the same one
export function resolveDeveloper(mods: Mod[], key: string): { id: string; path: string } | null {
  const devs = mods.flatMap(getModDevelopers)
  let id: string | null = devs.some((dev) => dev.user === key) ? key : null
  if (!id) {
    const lower = key.toLowerCase()
    const owners = new Set(devs.filter((dev) => dev.cachedUsername?.toLowerCase() === lower).map(getDeveloperId))
    if (owners.size === 1) id = [...owners][0]
  }
  if (!id) return null
  const developerId = id

  const handle = getDeveloperInfo(mods, developerId).name
  const handleTaken = !!handle && getDevelopers(mods).some((dev) => dev.id !== developerId && dev.name === handle)
  return { id: developerId, path: developerPath(handle && !handleTaken ? handle : developerId) }
}

export const isModOfDeveloper = (mod: Mod, developerId: string) =>
  getModDevelopers(mod).some((dev) => dev.user === developerId || (!dev.user && dev.cachedUsername === developerId))

export interface Developer {
  id: string
  name: string
  // Their entry on the newest mod that has an avatar (or the newest mod), for DeveloperAvatar
  avatarMod: DeveloperRef
  modCount: number
  latestUpload?: number
  // Their page: by current handle, or by ID when there's none or it's not unique
  href: string
  // A modlist.org team rather than a person
  isTeam: boolean
  // Their nickname from modlist.org, or the handle (`name`, which addresses their page)
  displayName: string
}

// Groups mods by developer; name/avatar come from the developer's newest mod
export function getDevelopers(mods: Mod[]): Developer[] {
  const byId = new Map<string, { mod: Mod; dev: DeveloperRef }[]>()
  for (const mod of mods) {
    if (!isListedMod(mod)) continue
    for (const dev of getModDevelopers(mod)) {
      const id = getDeveloperId(dev)
      if (!id) continue
      const list = byId.get(id)
      if (list) list.push({ mod, dev })
      else byId.set(id, [{ mod, dev }])
    }
  }
  const developers = [...byId].map(([id, entries]) => {
    const sorted = entries.sort((a, b) => (b.mod.uploadedTimestamp || 0) - (a.mod.uploadedTimestamp || 0))
    return {
      id,
      name: sorted.find((entry) => entry.dev.cachedUsername)?.dev.cachedUsername || id,
      displayName: "",
      avatarMod: (sorted.find((entry) => entry.dev.cachedAvatar) ?? sorted[0]).dev,
      modCount: new Set(sorted.map((entry) => entry.mod)).size,
      latestUpload: sorted[0].mod.uploadedTimestamp,
      href: "",
      isTeam: !!sorted[0].dev.isTeam,
    }
  })
  const nameCount = new Map<string, number>()
  for (const dev of developers) nameCount.set(dev.name, (nameCount.get(dev.name) ?? 0) + 1)
  for (const dev of developers) dev.href = developerPath(nameCount.get(dev.name) === 1 ? dev.name : dev.id)
  for (const dev of developers) {
    dev.displayName = byId.get(dev.id)!.find((entry) => entry.dev.displayName)?.dev.displayName || dev.name
  }
  return developers
}

export const getAvatarUrl = (dev: DeveloperRef) => {
  const avatar = dev.cachedAvatar
  if (!avatar) return null
  if (/^https?:\/\//.test(avatar)) return avatar
  // Bare avatar hash
  if (dev.user) return `https://cdn.discordapp.com/avatars/${dev.user}/${avatar}.${avatar.startsWith("a_") ? "gif" : "png"}?size=128`
  return null
}

// Server-side fetch shared by the API route and server components
export async function fetchModsFromUpstream(): Promise<Mod[]> {
  const response = await fetch(MODS_API_URL, {
    headers: { Accept: "application/json" },
    // Cache the upstream response for an hour. Pages using it can't regenerate more often than this, and
    // each regeneration counts against Vercel's ISR write and CPU quotas; new mods show up within the hour.
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    throw new Error(`API returned ${response.status}`)
  }
  return dropOldDuplicates(normalizeMods(await response.json()).map(slimMod))
}

// The bot addresses mods by name, but its list can hold an older entry under the same one: only the newest is
// the mod, and the other would be a second card opening the wrong page
function dropOldDuplicates(mods: Mod[]) {
  const newest = new Map<string, Mod>()
  for (const mod of mods) {
    if (!isListedMod(mod)) continue
    const other = newest.get(mod.name)
    if (!other || (mod.uploadedTimestamp || 0) > (other.uploadedTimestamp || 0)) newest.set(mod.name, mod)
  }
  return mods.filter((mod) => !isListedMod(mod) || newest.get(mod.name) === mod)
}

// One mod: GET {MODS_API_URL}{name}/ (latest, with its version history) or {MODS_API_URL}{name}/{version}
export async function fetchModVersionFromUpstream(name: string, version?: string): Promise<Mod | null> {
  // Same shapes as the bot serves them: mods/{name}/ (with history) and mods/{name}/{version}
  const path = version ? `${encodeURIComponent(name)}/${encodeURIComponent(version)}` : `${encodeURIComponent(name)}/`
  const response = await fetch(`${MODS_API_URL}${path}`, {
    headers: { Accept: "application/json" },
    // Published versions don't change; the latest entry does
    next: { revalidate: version ? 86400 : 300 },
    signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`API returned ${response.status}`)
  const data = await response.json()
  const entry = (Array.isArray(data) ? data[0] : (data?.mod ?? data)) as Mod | undefined
  return entry && typeof entry === "object" ? slimMod(entry) : null
}
