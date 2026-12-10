"use client"

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2 } from "lucide-react"
import { findModByKey, type Mod } from "@/lib/mods"
import { rememberNames } from "@/lib/mentions"
import { useT } from "@/lib/use-lang"
import { BackButton } from "@/components/back-button"
import { useMods } from "@/components/mod-card"
import { ModDetailView, ModLogo } from "@/components/mod-detail"
import { DiscordText } from "@/components/mod-markdown"

// Standalone page for a shared /mods/[id] link
export default function ModPage({
  modId,
  initialMods,
  mentionNames,
}: {
  modId: string
  initialMods?: Mod[]
  mentionNames?: Record<string, string>
}) {
  const { t } = useT()
  if (mentionNames) rememberNames(mentionNames)
  const { mods, isLoading } = useMods(initialMods)
  const mod = findModByKey(mods, modId)

  return (
    <div className="space-y-6">
      <BackButton fallbackHref="/" fallbackLabel="common.allMods" />

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      )}

      {!isLoading && !mod && (
        <Card>
          <CardHeader>
            <CardTitle>{t("detail.notFound")}</CardTitle>
            <CardDescription>{t("detail.notFoundHint")}</CardDescription>
          </CardHeader>
        </Card>
      )}

      {mod && <ModPageContent mod={mod} />}
    </div>
  )
}

function ModPageContent({ mod }: { mod: Mod }) {
  return (
    <article className="space-y-6">
      <h1 className="flex items-center gap-3 border-b border-border pb-5 text-3xl font-bold tracking-tight">
        <ModLogo mod={mod} className="h-10 w-10" />
        <span className="min-w-0">
          <DiscordText text={mod.name} />
        </span>
      </h1>
      <ModDetailView mod={mod} variant="page" />
    </article>
  )
}
