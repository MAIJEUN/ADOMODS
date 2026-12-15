"use client"

import { useState } from "react"
import useSWRImmutable from "swr/immutable"
import { Button } from "@/components/ui/button"
import { Languages, Loader2 } from "lucide-react"
import { needsTranslation } from "@/lib/language"
import { getModKey, showsModlistData, type Mod } from "@/lib/mods"
import { useT } from "@/lib/use-lang"

// Inlined at build time from whether ANTHROPIC_API_KEY is set (next.config.mjs)
const TRANSLATION_ENABLED = process.env.NEXT_PUBLIC_TRANSLATION_ENABLED === "1"

const fetcher = async (url: string): Promise<string> => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Translation failed (${res.status})`)
  return (await res.json()).text
}

export interface DescriptionTranslation {
  // Whether to offer a translation at all
  available: boolean
  // The translated text while the translation is switched on and loaded
  text: string | null
  active: boolean
  loading: boolean
  failed: boolean
  // The text is modlist.org's own translation rather than a machine translation
  official: boolean
  toggle: () => void
}

export function useDescriptionTranslation(mod: Mod): DescriptionTranslation {
  const { lang } = useT()
  // Mods shown with modlist.org's data may come with the uploader's own translation, shown right away
  const official = showsModlistData(mod) ? mod.modlist?.translations?.[lang]?.description : undefined
  return useTranslation(mod.description ?? "", { name: getModKey(mod), version: mod.version ?? "" }, official)
}

// A modlist.org changelog (looked up by the server from the mod, version and branch)
export function useChangelogTranslation(mod: Mod, changelog: string, branch?: string): DescriptionTranslation {
  return useTranslation(changelog, {
    name: getModKey(mod),
    version: mod.version ?? "",
    field: "changelog",
    ...(branch ? { branch } : {}),
  })
}

function useTranslation(text: string, params: Record<string, string>, official?: string): DescriptionTranslation {
  const { lang } = useT()
  // v changes when the API starts answering differently, so CDN-cached answers aren't reused
  const key = `/api/translate?${new URLSearchParams({ ...params, lang, v: "4" })}`
  // Switched on (or, for an official translation, off) for one text, version and language; picking another
  // one shows its default text again
  const [toggledKey, setToggledKey] = useState<string | null>(null)
  const active = official ? toggledKey !== key : toggledKey === key
  const available = !!official || (TRANSLATION_ENABLED && !!text && needsTranslation(text, lang))

  const { data, error, isLoading } = useSWRImmutable(available && active && !official ? key : null, fetcher, {
    shouldRetryOnError: false,
  })

  return {
    available,
    text: active ? (official ?? data ?? null) : null,
    active,
    loading: active && !official && isLoading,
    failed: active && !official && !!error,
    official: !!official,
    toggle: () => setToggledKey(toggledKey === key ? null : key),
  }
}

export function TranslateButton({ translation }: { translation: DescriptionTranslation }) {
  const { t } = useT()
  if (!translation.available) return null

  return (
    <Button
      variant="ghost"
      size="sm"
      className="ml-auto h-7 gap-1.5 px-2 text-xs font-normal text-muted-foreground"
      data-track="translate"
      onClick={translation.toggle}
    >
      {translation.loading ? (
        <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Languages aria-hidden className="h-3.5 w-3.5" />
      )}
      {translation.active ? t("detail.showOriginal") : t("detail.translate")}
    </Button>
  )
}

// Shown above a translated description, or in place of it when translating failed
export function TranslationNotice({ translation }: { translation: DescriptionTranslation }) {
  const { t } = useT()
  if (translation.failed) {
    return (
      <p role="status" className="mb-3 text-xs text-destructive">
        {t("detail.translateError")}
      </p>
    )
  }
  if (!translation.text) return null
  return (
    <p role="status" className="mb-3 text-xs text-muted-foreground">
      {translation.official ? t("detail.officialTranslation") : t("detail.translatedNotice")}
    </p>
  )
}
