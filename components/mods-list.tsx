"use client"

import Link from "next/link"
import { useState, useMemo, useEffect, useLayoutEffect, useCallback, useRef } from "react"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Loader2 } from "lucide-react"
import { stripDiscordEmoji } from "@/lib/discord-markdown"
import { useFavorites } from "@/lib/favorites"
import { matchesQuery, toChosungKey } from "@/lib/hangul"
import { countActiveFilters, MOD_SOURCES, ModFilters, SORT_TYPES, type FilterState, type SortType } from "@/components/mod-filters"
import {
  getDeveloperId,
  getDisplayName,
  getModDevelopers,
  getDevelopers,
  getModHref,
  getModId,
  isDiscordMod,
  isListedMod,
  isModlistMod,
  isUploadedWithin,
  RECENT_MOD_DAYS,
  type Mod,
  type ModSource,
} from "@/lib/mods"
import { trackOnce } from "@/lib/track"
import { useT } from "@/lib/use-lang"
import { isPlainClick, ModCard, useMods } from "@/components/mod-card"
import { useModDialog } from "@/components/mod-detail"
import { DiscordText } from "@/components/mod-markdown"
import { LoadError } from "@/components/load-error"
import { HorizontalScroller } from "@/components/horizontal-scroller"

// "10/14" style date for the compact recent row
const formatShortDate = (timestamp: number | undefined, locale: string, timeZone: string) =>
  timestamp ? new Date(timestamp).toLocaleDateString(locale, { month: "numeric", day: "numeric", timeZone }) : ""

// Leading emoji like <:name:id> shouldn't decide the alphabetical order
const sortName = (mod: Mod) => stripDiscordEmoji(mod.name || "")

// Cards are rendered in pages as the user scrolls; rendering hundreds of markdown cards at once is slow
const PAGE_SIZE = 24
// Above-the-fold cards whose thumbnails load eagerly
const EAGER_CARDS = 6
const RECENT_LIMIT = 8

// List state kept across client-side navigations, so coming back from a developer page
// restores the search, filters, loaded cards and scroll position
const savedState = {
  searchQuery: "",
  sortBy: "newest" as SortType,
  filters: {} as FilterState,
  visibleCount: PAGE_SIZE,
  scrollY: 0,
}

// ?q=...&sort=...&dev=<id>&dev=<id>&fav=1&src=modlist — shareable and survives reloads
const parseQuery = (search: string) => {
  const params = new URLSearchParams(search)
  const sort = params.get("sort")
  const source = params.get("src") as ModSource | null
  const developers = params.getAll("dev").filter(Boolean)
  return {
    searchQuery: params.get("q") ?? "",
    sortBy: SORT_TYPES.includes(sort as SortType) ? (sort as SortType) : "newest",
    filters: {
      developers: developers.length > 0 ? developers : undefined,
      favoritesOnly: params.get("fav") === "1" || undefined,
      source: source && MOD_SOURCES.includes(source) ? source : undefined,
    } satisfies FilterState,
  }
}

const buildQuery = (searchQuery: string, sortBy: SortType, filters: FilterState) => {
  const params = new URLSearchParams()
  if (searchQuery.trim()) params.set("q", searchQuery.trim())
  if (sortBy !== "newest") params.set("sort", sortBy)
  for (const id of filters.developers ?? []) params.append("dev", id)
  if (filters.favoritesOnly) params.set("fav", "1")
  if (filters.source) params.set("src", filters.source)
  const query = params.toString()
  return query ? `?${query}` : ""
}

function LoadMoreSentinel({ onLoadMore }: { onLoadMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Re-created whenever onLoadMore changes (after each page), so it fires again if still in view
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && onLoadMore(), {
      rootMargin: "1200px 0px",
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [onLoadMore])

  return <div ref={ref} aria-hidden className="h-px" />
}

function RecentMods({ mods, onOpen }: { mods: Mod[]; onOpen: (mod: Mod) => void }) {
  const { t, locale, timeZone } = useT()
  if (mods.length === 0) return null

  return (
    <section className="space-y-2.5">
      <h2 className="text-sm font-medium text-muted-foreground">{t("list.recent")}</h2>
      <HorizontalScroller className="gap-2">
        {mods.map((mod) => (
          <a
            key={getModId(mod)}
            href={getModHref(mod)}
            onClick={(e) => {
              if (!isPlainClick(e)) return
              e.preventDefault()
              onOpen(mod)
            }}
            className="flex w-48 shrink-0 snap-start flex-col rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:bg-accent"
          >
            <span className="truncate text-sm font-semibold">
              <DiscordText text={mod.name} />
            </span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="truncate">{getDisplayName(mod)}</span>
              <span className="ml-auto shrink-0">{formatShortDate(mod.uploadedTimestamp, locale, timeZone)}</span>
            </span>
          </a>
        ))}
      </HorizontalScroller>
    </section>
  )
}

export default function ModsList({ initialMods }: { initialMods?: Mod[] }) {
  const { t } = useT()
  const [searchQuery, setSearchQuery] = useState(savedState.searchQuery)
  const [debouncedSearch, setDebouncedSearch] = useState(savedState.searchQuery)
  const [sortBy, setSortBy] = useState<SortType>(savedState.sortBy)
  const [filters, setFilters] = useState<FilterState>(savedState.filters)
  // Becomes true once the URL query has been read, so the URL isn't overwritten before that
  const [urlReady, setUrlReady] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery)
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  // A query in the URL wins over the remembered state (shared links, reloads)
  useEffect(() => {
    if (window.location.search) {
      const fromUrl = parseQuery(window.location.search)
      setSearchQuery(fromUrl.searchQuery)
      setDebouncedSearch(fromUrl.searchQuery)
      setSortBy(fromUrl.sortBy)
      setFilters(fromUrl.filters)
    }
    setUrlReady(true)
  }, [])

  // Mirror the list state into the URL (replace, so typing doesn't add history entries)
  useEffect(() => {
    if (!urlReady || window.location.pathname !== "/") return
    const query = buildQuery(debouncedSearch, sortBy, filters)
    if (query !== window.location.search) window.history.replaceState(null, "", `/${query}`)
  }, [urlReady, debouncedSearch, sortBy, filters])

  // "/" focuses the search box
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement
      if (target.closest("input, textarea, select, [contenteditable=true]")) return
      e.preventDefault()
      searchInputRef.current?.focus()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  const { mods: modsArray, error, isLoading, retry } = useMods(initialMods)
  const { openMod, dialog } = useModDialog(modsArray)
  const { favorites } = useFavorites()

  // Lowercased search text (and initial consonants for ㅋㅂㅇ-style queries) per mod,
  // built once per data load instead of on every keystroke
  const searchIndex = useMemo(
    () =>
      new Map(
        modsArray.map((mod) => [
          mod,
          {
            name: sortName(mod).toLowerCase(),
            text: [mod.name, mod.description, mod.modlist?.summary, mod.author, ...getModDevelopers(mod).flatMap((dev) => [dev.cachedUsername, dev.displayName])]
              .filter(Boolean)
              .join("\n")
              .toLowerCase(),
            chosung: toChosungKey(`${sortName(mod)} ${getModDevelopers(mod).map(getDisplayName).join(" ")}`),
          },
        ]),
      ),
    [modsArray],
  )

  const developers = useMemo(
    () => getDevelopers(modsArray).sort((a, b) => a.displayName.localeCompare(b.displayName, "ko")),
    [modsArray],
  )

  const filteredAndSortedMods = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase()
    const nameHits = query
      ? new Set(modsArray.filter((mod) => {
          const name = searchIndex.get(mod)!.name
          return matchesQuery(name, toChosungKey(name), query)
        }))
      : null
    return modsArray
      .filter((mod: Mod) => {
        if (!isListedMod(mod)) return false
        if (
          filters.developers?.length &&
          !getModDevelopers(mod).some((dev) => filters.developers!.includes(getDeveloperId(dev) ?? ""))
        )
          return false
        if (filters.favoritesOnly && !favorites.has(getModId(mod))) return false
        if (filters.source === "discord" && !isDiscordMod(mod)) return false
        if (filters.source === "modlist" && !isModlistMod(mod)) return false
        if (!query) return true
        const entry = searchIndex.get(mod)
        return !!entry && matchesQuery(entry.text, entry.chosung, query)
      })
      .sort((a: Mod, b: Mod) => {
        switch (sortBy) {
          case "newest":
            // Searching: mods named like that before ones that only mention it
            if (nameHits && nameHits.has(a) !== nameHits.has(b)) return nameHits.has(a) ? -1 : 1
            return (b.uploadedTimestamp || 0) - (a.uploadedTimestamp || 0)
          case "oldest":
            return (a.uploadedTimestamp || 0) - (b.uploadedTimestamp || 0)
          case "name-asc":
            return sortName(a).localeCompare(sortName(b), "ko")
          case "name-desc":
            return sortName(b).localeCompare(sortName(a), "ko")
          default:
            return 0
        }
      })
  }, [modsArray, searchIndex, filters, favorites, debouncedSearch, sortBy])

  const listedCount = useMemo(() => modsArray.filter(isListedMod).length, [modsArray])

  // Counts what people search for (and whether anything matched), once they've stopped typing (lib/track.ts)
  const resultCount = useRef(0)
  resultCount.current = filteredAndSortedMods.length
  const loaded = modsArray.length > 0
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase()
    if (q.length < 2 || !loaded) return
    const timer = setTimeout(() => trackOnce(`search:${q}`, { type: "search", q, found: resultCount.current > 0 }), 1500)
    return () => clearTimeout(timer)
  }, [searchQuery, loaded])

  const activeFilterCount = countActiveFilters(filters)
  const isFiltering = activeFilterCount > 0 || debouncedSearch.trim() !== ""

  // Shown above the list only when browsing without a search or filters
  const recentMods = useMemo(
    () =>
      modsArray
        .filter((mod) => isListedMod(mod) && isUploadedWithin(mod, RECENT_MOD_DAYS))
        .sort((a, b) => (b.uploadedTimestamp || 0) - (a.uploadedTimestamp || 0))
        .slice(0, RECENT_LIMIT),
    [modsArray],
  )

  // Changing the search, sort or filters starts again from the first page
  const listKey = JSON.stringify([debouncedSearch, sortBy, filters])
  const [visible, setVisible] = useState({ key: listKey, count: savedState.visibleCount })
  const visibleCount = visible.key === listKey ? visible.count : PAGE_SIZE
  const visibleMods = filteredAndSortedMods.slice(0, visibleCount)
  const loadMore = useCallback(
    () => setVisible({ key: listKey, count: visibleCount + PAGE_SIZE }),
    [listKey, visibleCount],
  )

  useEffect(() => {
    Object.assign(savedState, { searchQuery, sortBy, filters, visibleCount })
  }, [searchQuery, sortBy, filters, visibleCount])

  // Restore the scroll position from the last visit; save it when leaving
  useLayoutEffect(() => {
    if (savedState.scrollY) window.scrollTo(0, savedState.scrollY)
    return () => {
      savedState.scrollY = window.scrollY
    }
  }, [])

  return (
    <div className="space-y-8">
      <div className="space-y-5">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            {t("home.title")}
            {listedCount > 0 && <span className="ml-2 font-medium text-muted-foreground/70">{listedCount}</span>}
          </h1>
        </header>
        <ModFilters
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchInputRef={searchInputRef}
          sortBy={sortBy}
          onSortChange={setSortBy}
          filters={filters}
          onFiltersChange={setFilters}
          developers={developers}
          favoritesCount={favorites.size}
        />
      </div>

      {!isFiltering && !isLoading && !error && <RecentMods mods={recentMods} onOpen={openMod} />}

      {/* Loading State */}
      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      )}

      {/* Error State */}
      {error && <LoadError onRetry={retry} />}

      {/* Mods Grid */}
      {!isLoading && !error && (
        <section className="space-y-2.5">
          {/* Announced to screen readers whenever the result count changes */}
          <h2 role="status" aria-live="polite" className="text-sm font-medium text-muted-foreground">
            {isFiltering ? t("list.results", { n: filteredAndSortedMods.length }) : t("list.all")}
          </h2>
          {filteredAndSortedMods.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>{modsArray.length === 0 ? t("list.noData") : t("list.noResults")}</CardTitle>
                <CardDescription>
                  {modsArray.length === 0
                    ? t("list.noDataHint")
                    : filters.favoritesOnly && favorites.size === 0
                      ? t("list.noFavorites")
                      : t("list.tryOther")}
                </CardDescription>
                {isFiltering && (
                  <div className="pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setFilters({})
                        setSearchQuery("")
                        setDebouncedSearch("")
                      }}
                    >
                      {t("list.resetFilters")}
                    </Button>
                  </div>
                )}
              </CardHeader>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {visibleMods.map((mod: Mod, index: number) => (
                <ModCard key={getModId(mod) || index} mod={mod} onOpen={openMod} eager={index < EAGER_CARDS} />
              ))}
            </div>
          )}
        </section>
      )}

      {visibleCount < filteredAndSortedMods.length && <LoadMoreSentinel onLoadMore={loadMore} />}

      {/* A plain link to every mod, for scanning the whole list (and for search engines) */}
      <p className="text-center text-sm">
        <Link href="/mods" className="text-muted-foreground underline underline-offset-2 hover:text-foreground">
          {t("index.link")}
        </Link>
      </p>

      {dialog}
    </div>
  )
}
