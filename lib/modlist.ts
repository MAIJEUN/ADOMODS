import type { Lang } from "@/lib/i18n"
import { getModHref, type DeveloperRef, type Mod, type ModVersion } from "@/lib/mods"

// modlist.org (https://github.com/modlist-org/modlist-org): a second mod listing next to the ADOFAI.gg Discord
// bot. Its public API is the one the site itself uses; listed here with the modlist.org team's permission.
export const MODLIST_URL = "https://modlist.org"
const LIST_URL = `${MODLIST_URL}/api/mods?game=adofai&limit=100&sortBy=updated`
// The API allows 100 per page; ADOFAI has ~20 mods, so this is plenty of headroom
const MAX_PAGES = 5

// Which bot entry a modlist.org mod is, by slug, where name matching gets it wrong: a bot mod name, or null
// for a modlist.org mod that only shares its name with a bot entry (see findBotMatch)
const MODLIST_MATCHES: Record<string, string | null> = {}

// Only the fields used here
interface ModlistUser {
  _id: string
  username?: string
  globalName?: string | null
  avatar?: string | null
}

// A modlist.org user as a developer here: their Discord ID when the avatar link gives it away, so their bot
// uploads share the page
const userRef = (user: ModlistUser): DeveloperRef => ({
  user: discordIdOf(user.avatar) ?? `modlist:${user._id}`,
  cachedUsername: user.username ?? undefined,
  displayName: user.globalName || undefined,
  cachedAvatar: user.avatar ?? undefined,
})

interface ModlistVersion {
  _id: string
  branchId?: string | null
  version: string
  changelog?: string
  createdAt?: string
  isApproved?: boolean
  files?: { index: number; loader?: string; platform?: string; gameVersion?: string }[]
}

export interface ModlistMod {
  _id: string
  name: string
  slug: string
  summary?: string
  description?: string
  translations?: Record<string, { summary?: string; description?: string }>
  games?: string[]
  // A user object for personal mods; the API leaves it null for organization mods
  authorId?: ModlistUser | string | null
  organization?: { _id: string; name: string; slug: string; logo?: string; memberIds?: string[] } | null
  collaboratorIds?: (ModlistUser | string)[]
  // Slugs of the mods it needs
  dependencies?: string[]
  // Download count and staff pick (used by the admin stats page)
  downloads?: number
  isFeatured?: boolean
  logo?: string
  sourceUrl?: string
  communityUrl?: string
  isApproved?: boolean
  defaultBranchId?: string | null
  branches?: {
    _id: string
    name: string
    isBeta?: boolean
    isDefault?: boolean
    position?: number
    // Also offers the newer releases of this branch (see syncChain)
    syncedBranchId?: string | null
  }[]
  versions?: ModlistVersion[]
  latestVersion?: ModlistVersion | null
}

// modlist.org's locales by site language
const LOCALES: Partial<Record<Lang, string>> = { ko: "ko-KR", en: "en-US", zh: "zh-CN" }

// The mod's page; with a branch, the download button resolves that branch's files
export const modlistPageUrl = (slug: string, branch?: string) =>
  `${MODLIST_URL}/mods/${encodeURIComponent(slug)}${branch ? `?branch=${encodeURIComponent(branch)}` : ""}`
export const modlistTeamUrl = (slug: string) => `${MODLIST_URL}/orgs/${encodeURIComponent(slug)}`

// The mod's slug when the link is its modlist.org page or download link
export function parseModlistSlug(url: URL): string | null {
  if (url.hostname !== "modlist.org" && url.hostname !== "www.modlist.org") return null
  const match = /^\/(?:api\/)?mods\/([\w.-]+)(?:\/download)?\/?$/.exec(url.pathname)
  return match ? match[1].toLowerCase() : null
}

const absolute = (path?: string) => {
  if (!path) return undefined
  if (/^https:\/\//.test(path)) return path
  return path.startsWith("/") ? `${MODLIST_URL}${path}` : undefined
}

const timestamp = (date?: string) => {
  const time = date ? Date.parse(date) : NaN
  return Number.isNaN(time) ? undefined : time
}

const discordIdOf = (avatar?: string | null) => /\/avatars\/(\d{15,21})\//.exec(avatar ?? "")?.[1]

async function fetchPage(page: number): Promise<{ mods: ModlistMod[]; totalPages: number }> {
  const response = await fetch(`${LIST_URL}&page=${page}`, {
    headers: { Accept: "application/json" },
    // Same hourly cache as the bot's list (lib/mods.ts)
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`modlist.org returned ${response.status}`)
  const data = (await response.json()) as { mods?: ModlistMod[]; pagination?: { totalPages?: number } }
  return { mods: Array.isArray(data.mods) ? data.mods : [], totalPages: data.pagination?.totalPages ?? 1 }
}

export async function fetchModlistMods(): Promise<ModlistMod[]> {
  const first = await fetchPage(1)
  const mods = [...first.mods]
  for (let page = 2; page <= Math.min(first.totalPages, MAX_PAGES); page++) mods.push(...(await fetchPage(page)).mods)
  return mods.filter((mod) => mod.isApproved !== false && mod.slug && mod.name && (mod.games ?? []).includes("adofai"))
}

const approvedVersions = (mod: ModlistMod) =>
  (mod.versions ?? [])
    .filter((v) => v.version && v.isApproved !== false)
    .sort((a, b) => (timestamp(b.createdAt) ?? 0) - (timestamp(a.createdAt) ?? 0))

// modlist.org's default branch, or (when nothing is published there) the branch of the newest version.
// The bot's uploads are filed under it.
const defaultBranchOf = (mod: ModlistMod, versions = approvedVersions(mod)) => {
  const branch = mod.defaultBranchId ?? undefined
  if (!branch || versions.some((v) => !v.branchId || v.branchId === branch)) return branch
  return versions[0]?.branchId ?? branch
}

// A version without a branch belongs to the default one, as modlist.org files it
const branchOfVersion = (mod: ModlistMod, v: ModlistVersion) => v.branchId ?? mod.defaultBranchId ?? undefined

// A branch and the branches it syncs from, in turn (modlist.org's branchSyncChain): a synced branch offers
// their releases too, e.g. an alpha channel that also gets each stable release
function syncChain(mod: ModlistMod, branch: string | undefined): Set<string> {
  const seen = new Set<string>()
  const next = new Map((mod.branches ?? []).map((b) => [b._id, b.syncedBranchId ?? undefined]))
  for (let id = branch; id && !seen.has(id); id = next.get(id)) seen.add(id)
  return seen
}

// A version string on a branch, as modlist.org finds it: on that branch itself, then on the branches it
// syncs from, then (with no branch asked for) anywhere
function findVersion(mod: ModlistMod, versions: ModlistVersion[], version: string, branch: string | undefined) {
  const target = branch ?? defaultBranchOf(mod, versions)
  const chain = syncChain(mod, target)
  const named = versions.filter((v) => v.version === version)
  return (
    named.find((v) => branchOfVersion(mod, v) === target) ??
    named.find((v) => chain.has(branchOfVersion(mod, v) ?? "")) ??
    (branch ? undefined : named[0])
  )
}

// The mod's current version: the newest upload on any branch (a beta newer than the stable release wins)
const latestVersionOf = (mod: ModlistMod) => approvedVersions(mod)[0]

const branchOf = (mod: ModlistMod, version: ModlistVersion | undefined) => version?.branchId ?? defaultBranchOf(mod)

// The modlist.org side of a mod, kept on the entry for the detail page
function toInfo(mod: ModlistMod, latest: ModlistVersion | undefined): NonNullable<Mod["modlist"]> {
  const translations: NonNullable<Mod["modlist"]>["translations"] = {}
  for (const [lang, locale] of Object.entries(LOCALES) as [Lang, string][]) {
    const entry = mod.translations?.[locale]
    if (entry?.summary || entry?.description) translations[lang] = { summary: entry.summary, description: entry.description }
  }
  return {
    slug: mod.slug,
    version: latest?.version,
    uploadedTimestamp: timestamp(latest?.createdAt),
    summary: mod.summary || undefined,
    translations: Object.keys(translations).length > 0 ? translations : undefined,
    changelog: latest?.changelog?.trim() || undefined,
    logo: absolute(mod.logo),
    sourceUrl: mod.sourceUrl || undefined,
    communityUrl: mod.communityUrl || undefined,
    team: mod.organization ? { name: mod.organization.name, slug: mod.organization.slug } : undefined,
    branch: branchOf(mod, latest),
    defaultBranch: defaultBranchOf(mod),
    branches: branchesOf(mod),
  }
}

// Branches that have published versions, in modlist.org's order; only kept when there's more than one
function branchesOf(mod: ModlistMod): NonNullable<Mod["modlist"]>["branches"] {
  const versions = approvedVersions(mod)
  const branches = [...(mod.branches ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .filter((b) => {
      const chain = syncChain(mod, b._id)
      return versions.some((v) => chain.has(branchOfVersion(mod, v) ?? ""))
    })
    .map((b) => ({ id: b._id, name: b.name, beta: !!b.isBeta || undefined, synced: b.syncedBranchId ?? undefined }))
  return branches.length > 1 ? branches : undefined
}

// Who the mod is listed under: its team (`team:` keeps teams apart from Discord user IDs), or its uploader
function ownerOf(mod: ModlistMod): DeveloperRef {
  const author = typeof mod.authorId === "object" ? mod.authorId : null
  const team = mod.organization
  if (team) return { user: `team:${team.slug}`, cachedUsername: team.name, cachedAvatar: absolute(team.logo), isTeam: true }
  return author ? userRef(author) : { user: undefined, cachedUsername: undefined, cachedAvatar: undefined }
}

// Everyone modlist.org credits, as it lists them: the team or author, then collaborators outside the team
function developersOf(mod: ModlistMod): DeveloperRef[] {
  const owner = ownerOf(mod)
  const author = typeof mod.authorId === "object" ? mod.authorId : null
  const skip = new Set([...(mod.organization?.memberIds ?? []), ...(author ? [author._id] : [])])
  const collaborators = (mod.collaboratorIds ?? [])
    .filter((c): c is ModlistUser => typeof c === "object" && !!c && !skip.has(c._id))
    .map(userRef)
  return [owner, ...collaborators]
}

// Every published version, each with its branch
const toVersions = (mod: ModlistMod): ModVersion[] =>
  approvedVersions(mod).map((v) => ({
    version: v.version,
    uploadedTimestamp: timestamp(v.createdAt),
    source: "modlist" as const,
    branch: branchOfVersion(mod, v),
  }))

// A modlist.org mod as a list entry of its own (no bot entry to merge into)
export function modlistToMod(mod: ModlistMod): Mod | null {
  const latest = latestVersionOf(mod)
  if (!latest) return null
  return {
    _id: `modlist:${mod._id}`,
    id: `modlist:${mod._id}`,
    name: mod.name,
    ...modlistFields(mod, latest),
  }
}

// What modlist.org says about a mod, for an entry it's the newest source of
function modlistFields(mod: ModlistMod, latest: ModlistVersion) {
  return {
    description: mod.description?.trim() || mod.summary || undefined,
    version: latest.version,
    uploadedTimestamp: timestamp(latest.createdAt),
    // Off the default branch, the download is that branch's newest version
    download: modlistPageUrl(mod.slug, latest.branchId && latest.branchId !== defaultBranchOf(mod) ? latest.branchId : undefined),
    ...ownerOf(mod),
    developers: developersOf(mod),
    versions: toVersions(mod),
    sources: ["modlist"],
    primary: "modlist",
    modlist: toInfo(mod, latest),
  } satisfies Partial<Mod>
}

// Compares names without emoji, case, spaces or punctuation ("<:icon:1> Just Enough Accuracy" = "JustEnoughAccuracy")
const nameKey = (name?: string) =>
  (name ?? "")
    .replace(/<a?:\w+:\d+>/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")

function linkedSlug(mod: Mod) {
  for (const link of [mod.parsedDownload, mod.download]) {
    try {
      const slug = link ? parseModlistSlug(new URL(link)) : null
      if (slug) return slug
    } catch {
      // Not a URL
    }
  }
  return null
}

// The bot entry a modlist.org mod is: one whose download link is its modlist.org page, or one with the same
// name, unless a personal modlist.org mod's Discord account isn't the bot uploader's (two mods that happen to
// share a name)
function findBotMatch(mod: ModlistMod, bySlug: Map<string, Mod>, byName: Map<string, Mod>): Mod | undefined {
  if (mod.slug in MODLIST_MATCHES) {
    const name = MODLIST_MATCHES[mod.slug]
    return name === null ? undefined : byName.get(nameKey(name))
  }
  const linked = bySlug.get(mod.slug.toLowerCase())
  if (linked) return linked
  const named = byName.get(nameKey(mod.name))
  if (!named) return undefined
  const author = typeof mod.authorId === "object" ? mod.authorId : null
  const discordId = mod.organization ? undefined : discordIdOf(author?.avatar)
  if (discordId && named.user && /^\d+$/.test(named.user) && named.user !== discordId) return undefined
  return named
}

// One list from both sources. A mod on both is one entry: the bot entry (its page address, uploader and
// description stay), with modlist.org's versions added and, when modlist.org has the newer upload, its
// version, date and download.
export function mergeModlist(botMods: Mod[], modlistMods: ModlistMod[], isListed: (mod: Mod) => boolean): Mod[] {
  const merged = botMods.map((mod) => ({ ...mod, sources: ["discord" as const] }) satisfies Mod)
  // Listed entries first, so a hidden duplicate never wins
  const ordered = [...merged.filter(isListed), ...merged.filter((mod) => !isListed(mod))]
  const bySlug = new Map<string, Mod>()
  const byName = new Map<string, Mod>()
  for (const mod of ordered) {
    const slug = linkedSlug(mod)
    if (slug && !bySlug.has(slug)) bySlug.set(slug, mod)
    const key = nameKey(mod.name)
    if (key && !byName.has(key)) byName.set(key, mod)
  }

  const taken = new Set(botMods.map((mod) => mod.name))
  const added: Mod[] = []
  for (const source of modlistMods) {
    const match = findBotMatch(source, bySlug, byName)
    if (!match || match.modlist) {
      const mod = modlistToMod(source)
      if (!mod) continue
      // Same name as a different bot mod: the page needs its own address
      if (taken.has(mod.name)) mod.key = `${mod.name} (modlist)`
      taken.add(mod.key ?? mod.name)
      added.push(mod)
      continue
    }

    const latest = latestVersionOf(source)
    if (!latest) continue
    // The source with the newer upload decides what's shown: version, download, description and uploader.
    // The page address and the bot's Discord message link stay either way.
    if ((timestamp(latest.createdAt) ?? 0) > (match.uploadedTimestamp ?? 0)) {
      Object.assign(match, modlistFields(source, latest), {
        parsedDownload: undefined,
        // The post's pictures belong to the older Discord upload
        imageURL: undefined,
        thumbnail: undefined,
        cachedUsername: ownerOf(source).cachedUsername,
      })
    } else {
      // The bot's upload is current, and it belongs with the default branch
      match.modlist = { ...toInfo(source, latest), branch: defaultBranchOf(source) }
      match.versions = toVersions(source)
      match.primary = "discord"
    }
    match.sources = ["discord", "modlist"]
  }
  const all = [...merged, ...added]
  linkDependencies(all, modlistMods)
  return all
}

// Each mod's dependencies, linked to their entries here (or to modlist.org when they aren't listed)
function linkDependencies(mods: Mod[], modlistMods: ModlistMod[]) {
  const bySlug = new Map(mods.filter((mod) => mod.modlist).map((mod) => [mod.modlist!.slug.toLowerCase(), mod]))
  const needs = new Map(modlistMods.map((mod) => [mod.slug.toLowerCase(), mod.dependencies ?? []]))
  for (const mod of mods) {
    const slugs = mod.modlist && needs.get(mod.modlist.slug.toLowerCase())
    if (!slugs?.length) continue
    mod.modlist!.dependencies = slugs.map((slug) => {
      const target = bySlug.get(slug.toLowerCase())
      return target
        ? { name: target.name, href: getModHref(target), logo: target.modlist?.logo }
        : { name: slug, href: modlistPageUrl(slug), external: true }
    })
  }
}

// Server: one version's changelog, for versions older than the one carried on the list entry
export async function fetchModlistChangelog(slug: string, version: string, branch?: string): Promise<string | null> {
  const response = await fetch(`${MODLIST_URL}/api/mods/${encodeURIComponent(slug)}`, {
    headers: { Accept: "application/json" },
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`modlist.org returned ${response.status}`)
  const mod = (await response.json() as { mod?: ModlistMod }).mod
  const entry = mod && findVersion(mod, approvedVersions(mod), version, branch)
  return entry?.changelog?.trim() || null
}

const LOADER_NAMES: Record<string, string> = { melonloader: "MelonLoader", umm: "UMM", bepinex: "BepInEx" }
const PLATFORM_NAMES: Record<string, string> = { windows: "Windows", macos: "macOS", linux: "Linux" }

// Server: the files of a version (the latest stable one by default) as download links. Each link goes
// through modlist.org, which counts the download and redirects to the file.
export async function resolveModlistDownload(slug: string, version?: string, branch?: string) {
  const sourceUrl = modlistPageUrl(slug)
  const response = await fetch(`${MODLIST_URL}/api/mods/${encodeURIComponent(slug)}`, {
    headers: { Accept: "application/json" },
    next: { revalidate: 600 },
    signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 404) return { files: [], sourceUrl, note: "noLink" as const }
  if (!response.ok) throw new Error(`modlist.org returned ${response.status}`)
  const data = (await response.json()) as { mod?: ModlistMod; latestVersion?: ModlistVersion | null }
  const mod = data.mod
  const versions = mod ? approvedVersions(mod) : []
  const target = !mod
    ? undefined
    : version
      ? findVersion(mod, versions, version, branch)
      : branch
        ? versions.find((v) => syncChain(mod, branch).has(branchOfVersion(mod, v) ?? ""))
        : latestVersionOf(mod)
  if (!mod || !target) return { files: [], sourceUrl, note: "noLink" as const }

  const files = (target.files ?? []).map((file) => {
    const query = new URLSearchParams({ version: target.version, file: String(file.index) })
    if (target.branchId) query.set("branch", target.branchId)
    const label = [
      file.loader && (LOADER_NAMES[file.loader] ?? file.loader),
      file.platform && (PLATFORM_NAMES[file.platform] ?? file.platform),
      file.gameVersion && `ADOFAI ${file.gameVersion}`,
    ]
      .filter(Boolean)
      .join(" · ")
    return {
      name: label || `${mod.name} ${target.version}`,
      url: `${MODLIST_URL}/api/mods/${encodeURIComponent(mod.slug)}/download?${query}`,
    }
  })
  return { files, title: `${mod.name} ${target.version}`, sourceUrl, note: files.length === 0 ? ("noLink" as const) : undefined }
}

export interface ModlistTeam {
  name: string
  slug: string
  description?: string
  logo?: string
  members: { id: string; name: string; displayName?: string; avatar?: string; discordId?: string; role?: string }[]
}

// A team member on a team page: their page here when they have mods, else their Discord profile
export interface TeamMemberLink {
  name: string
  avatar?: string
  owner: boolean
  href?: string
  external?: string
}

// A team a person belongs to, on their page
export interface TeamLink {
  name: string
  logo?: string
  href: string
}

interface ModlistOrgResponse {
  organization?: {
    name: string
    slug: string
    description?: string
    logo?: string
    members?: { user?: ModlistUser; role?: string; status?: string }[]
  }
}

// Server: a team (modlist.org organization) and its members
export async function fetchModlistTeam(slug: string): Promise<ModlistTeam | null> {
  const response = await fetch(`${MODLIST_URL}/api/orgs/${encodeURIComponent(slug)}`, {
    headers: { Accept: "application/json" },
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`modlist.org returned ${response.status}`)
  const org = ((await response.json()) as ModlistOrgResponse).organization
  if (!org) return null
  return {
    name: org.name,
    slug: org.slug,
    description: org.description || undefined,
    logo: absolute(org.logo),
    members: (org.members ?? [])
      .filter((m) => m.user && (!m.status || m.status === "accepted"))
      .map((m) => ({
        id: m.user!._id,
        name: m.user!.username ?? m.user!._id,
        displayName: m.user!.globalName || undefined,
        avatar: m.user!.avatar || undefined,
        discordId: discordIdOf(m.user!.avatar),
        role: m.role,
      })),
  }
}

// Server: the given teams, skipping any that fail to load
export async function fetchModlistTeams(slugs: string[]): Promise<ModlistTeam[]> {
  const teams = await Promise.all(
    slugs.map((slug) =>
      fetchModlistTeam(slug).catch((error) => {
        console.error("modlist.org team fetch error:", error)
        return null
      }),
    ),
  )
  return teams.filter((team): team is ModlistTeam => !!team)
}
