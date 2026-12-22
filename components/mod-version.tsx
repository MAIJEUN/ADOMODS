"use client"

import { useMemo, useState } from "react"
import useSWR from "swr"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { History } from "lucide-react"
import { getModVersions, isDiscordMod, type Mod, type ModVersion } from "@/lib/mods"
import { modlistPageUrl } from "@/lib/modlist"
import { useT } from "@/lib/use-lang"

// Fields that differ between versions; everything else (name, author, IDs) comes from the latest entry
const VERSIONED_FIELDS = [
  "version",
  "description",
  "download",
  "parsedDownload",
  "uploadedTimestamp",
  "imageURL",
  "thumbnail",
] as const satisfies readonly (keyof Mod)[]

const fetcher = async (url: string): Promise<Mod> => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to load version (${res.status})`)
  return res.json()
}

export interface ModVersionState {
  // Versions of the selected branch, newest first
  versions: ModVersion[]
  selected: string | undefined
  select: (version: string) => void
  // modlist.org branches, when the mod has more than one, and the one picked (versions of the others are
  // only listed under their branch)
  branches?: { id: string; name: string; beta?: boolean }[]
  branch?: string
  // Branch of the latest version (the newest upload, whichever branch it's on)
  latestBranch?: string
  selectBranch: (branch: string) => void
  // Back to the version the list shows
  reset: () => void
  // True while showing the latest version (the mod entry itself)
  isLatest: boolean
  // The mod as it was in the selected version
  shown: Mod
  loading: boolean
  failed: boolean
}

// A branch and the branches it syncs from, in turn
function syncChain(branches: { id: string; synced?: string }[] | undefined, start: string | undefined) {
  const next = new Map((branches ?? []).map((b) => [b.id, b.synced]))
  const seen = new Set<string>()
  for (let id = start; id && !seen.has(id); id = next.get(id)) seen.add(id)
  return seen
}

// Both sources' versions; a version on both is taken from modlist.org, which has its files
function mergeVersions(modlist: ModVersion[] = [], discord: ModVersion[] = []) {
  const seen = new Set(modlist.map((v) => v.version))
  return [...modlist, ...discord.filter((v) => v?.version && !seen.has(v.version))]
}

export function useModVersion(mod: Mod): ModVersionState {
  // The bot's list doesn't include version history; its single-mod endpoint does, so fetch it on demand.
  // modlist.org versions come with the list.
  const { data: history } = useSWR(
    isDiscordMod(mod) ? `/api/mod-version?${new URLSearchParams({ name: mod.name })}` : null,
    fetcher,
    { revalidateOnFocus: false },
  )
  const info = mod.modlist
  const latestBranch = info?.branch
  const defaultBranch = info?.defaultBranch ?? latestBranch
  const allVersions = useMemo(
    () => getModVersions({ ...mod, versions: mergeVersions(mod.versions, history?.versions) }),
    [mod, history],
  )

  // A selection only applies to the mod it was made for (the dialog is reused across mods)
  const [selection, setSelection] = useState<{ mod: Mod; version?: string; branch?: string } | null>(null)
  const own = selection?.mod === mod ? selection : null
  const branch = own?.branch ?? latestBranch
  // A branch's versions, plus those of the branches it syncs from that it doesn't have itself (as
  // modlist.org lists them). The bot's versions belong with the default branch.
  const versions = useMemo(() => {
    const branchOf = (v: ModVersion) => (v.source === "modlist" ? (v.branch ?? defaultBranch) : defaultBranch)
    const own = allVersions.filter((v) => branchOf(v) === branch)
    const chain = syncChain(info?.branches, branch)
    if (chain.size <= 1) return own
    const ownNames = new Set(own.map((v) => v.version))
    return allVersions.filter(
      (v) => branchOf(v) === branch || (chain.has(branchOf(v) ?? "") && !ownNames.has(v.version)),
    )
  }, [allVersions, defaultBranch, branch, info])
  const selected = own?.version ?? (branch === latestBranch ? mod.version : versions[0]?.version)
  const isLatest = branch === latestBranch && (!selected || selected === mod.version)
  const selectedEntry = versions.find((v) => v.version === selected)
  const fromModlist = !isLatest && selectedEntry?.source === "modlist" && !!info

  const { data, error, isLoading } = useSWR(
    isLatest || fromModlist || !selected
      ? null
      : `/api/mod-version?${new URLSearchParams({ name: mod.name, version: selected })}`,
    fetcher,
    { revalidateOnFocus: false },
  )

  const shown = useMemo(() => {
    if (isLatest) return mod
    // modlist.org versions only differ in their files; the description stays the latest one
    if (fromModlist) {
      return {
        ...mod,
        version: selected,
        uploadedTimestamp: selectedEntry?.uploadedTimestamp,
        download: modlistPageUrl(info!.slug, branch !== defaultBranch ? branch : undefined),
        parsedDownload: undefined,
      }
    }
    if (!data) return mod
    // A version from the bot: its own description (Discord Markdown) and links
    const merged: Mod = { ...mod, primary: "discord" }
    for (const key of VERSIONED_FIELDS) (merged as unknown as Record<string, unknown>)[key] = data[key]
    merged.version = selected
    return merged
  }, [isLatest, fromModlist, data, mod, selected, selectedEntry, info, branch, defaultBranch])

  return {
    versions,
    selected,
    select: (version) => setSelection({ mod, version, branch }),
    branches: info?.branches,
    branch,
    latestBranch,
    selectBranch: (next) => setSelection({ mod, branch: next }),
    reset: () => setSelection(null),
    isLatest,
    shown,
    loading: !isLatest && !fromModlist && isLoading,
    failed: !isLatest && !fromModlist && !!error,
  }
}

// modlist.org branch (e.g. main / beta) as a row of buttons, scrolling sideways when they don't fit;
// switching shows that branch's newest version
export function BranchPicker({ state, className }: { state: ModVersionState; className?: string }) {
  const { t } = useT()
  if (!state.branches) return null
  return (
    <div
      role="radiogroup"
      aria-label={t("detail.branchPick")}
      className={`-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin] ${className ?? ""}`}
    >
      {state.branches.map((b) => {
        const active = b.id === state.branch
        return (
          <button
            key={b.id}
            type="button"
            role="radio"
            aria-checked={active}
            data-track="branch"
            onClick={() => !active && state.selectBranch(b.id)}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-transparent text-foreground hover:bg-accent"
            }`}
          >
            <span className="font-medium">{b.name}</span>
            {b.beta && (
              <span className={`text-xs ${active ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                {t("detail.branchBeta")}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function VersionPicker({ state, className }: { state: ModVersionState; className?: string }) {
  const { t, locale, timeZone } = useT()
  const latest = state.versions[0]?.version

  return (
    <Select value={state.selected} onValueChange={state.select}>
      <SelectTrigger aria-label={t("detail.versionPick")} className={className} data-track="version-select">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {state.versions.map((v) => (
          <SelectItem key={v.version} value={v.version}>
            <span className="font-medium">{v.version}</span>
            {v.version === latest && <span className="text-xs text-primary">{t("detail.versionLatest")}</span>}
            {v.uploadedTimestamp && (
              <span className="text-xs text-muted-foreground">
                {new Date(v.uploadedTimestamp).toLocaleDateString(locale, { timeZone })}
              </span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// Shown under the version picker while an older version is selected
export function OlderVersionNotice({ state }: { state: ModVersionState }) {
  const { t } = useT()
  if (state.isLatest) return null
  const latest = state.versions[0]?.version

  return (
    <div role="status" className="space-y-2 rounded-md border border-border bg-muted/50 p-3 text-sm">
      <p className="flex items-start gap-2">
        <History aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        {state.failed
          ? t("detail.versionLoadError")
          : state.branch !== state.latestBranch
            ? t("detail.otherBranchNotice", {
                b: state.branches?.find((b) => b.id === state.branch)?.name ?? "",
                v: state.selected ?? "",
              })
            : t("detail.olderVersionNotice", { v: state.selected ?? "" })}
      </p>
      {latest && (
        <Button variant="outline" size="sm" className="w-full" onClick={state.reset} data-track="version-latest">
          {t("detail.backToLatest")}
        </Button>
      )}
    </div>
  )
}
