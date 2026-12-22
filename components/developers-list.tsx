"use client"

import { useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, Search } from "lucide-react"
import { matchesQuery, toChosungKey } from "@/lib/hangul"
import { formatDate, getDevelopers, type Developer } from "@/lib/mods"
import { useT } from "@/lib/use-lang"
import { HoverLink } from "@/components/hover-link"
import { LoadError } from "@/components/load-error"
import { useMods } from "@/components/mod-card"
import { DeveloperAvatar } from "@/components/developer"

type DeveloperSort = "mods" | "recent" | "name"

const SORTERS: Record<DeveloperSort, (a: Developer, b: Developer) => number> = {
  mods: (a, b) => b.modCount - a.modCount || (b.latestUpload || 0) - (a.latestUpload || 0),
  recent: (a, b) => (b.latestUpload || 0) - (a.latestUpload || 0),
  name: (a, b) => a.displayName.localeCompare(b.displayName, "ko"),
}

export default function DevelopersList({ initialDevelopers }: { initialDevelopers: Developer[] }) {
  const { t, locale, timeZone } = useT()
  // Only asked for when the page came without any
  const { mods, error, isLoading, retry } = useMods(undefined, initialDevelopers.length === 0)
  const [query, setQuery] = useState("")
  const [sortBy, setSortBy] = useState<DeveloperSort>("mods")

  const developers = useMemo(
    () => (initialDevelopers.length > 0 ? initialDevelopers : getDevelopers(mods)),
    [initialDevelopers, mods],
  )
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return developers
      .filter(
        (dev) =>
          !q ||
          matchesQuery(`${dev.displayName} ${dev.name}`.toLowerCase(), toChosungKey(`${dev.displayName} ${dev.name}`), q),
      )
      .sort(SORTERS[sortBy])
  }, [developers, query, sortBy])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">{t("devs.title")}</h1>
        <Badge variant="secondary" role="status" className="px-3 py-1">
          {t("devs.count", { n: shown.length })}
        </Badge>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-md flex-1">
          <Search aria-hidden className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label={t("devs.search")}
            placeholder={t("devs.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={sortBy} onValueChange={(value) => setSortBy(value as DeveloperSort)}>
          <SelectTrigger aria-label={t("list.sort")} className="w-[180px]" data-track="dev-sort">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="mods">{t("devs.sortMods")}</SelectItem>
            <SelectItem value="recent">{t("devs.sortRecent")}</SelectItem>
            <SelectItem value="name">{t("devs.sortName")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      )}

      {error && <LoadError onRetry={retry} />}

      {!isLoading && !error && shown.length === 0 && (
        <p className="py-16 text-center text-sm text-muted-foreground">{t("list.noResults")}</p>
      )}

      {!isLoading && !error && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((dev) => (
            <HoverLink
              key={dev.id}
              href={dev.href}
              className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-accent/40"
            >
              <DeveloperAvatar mod={dev.avatarMod} size="lg" />
              <div className="min-w-0 space-y-1">
                <p className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-lg font-semibold">{dev.displayName}</span>
                  {dev.isTeam && (
                    <Badge variant="outline" className="shrink-0 rounded-full px-2 text-[11px]">
                      {t("dev.team")}
                    </Badge>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">{t("dev.modCount", { n: dev.modCount })}</p>
                {dev.latestUpload && (
                  <p className="text-xs text-muted-foreground">
                    {t("devs.latest", { date: formatDate(dev.latestUpload, locale, timeZone) })}
                  </p>
                )}
              </div>
            </HoverLink>
          ))}
        </div>
      )}
    </div>
  )
}
