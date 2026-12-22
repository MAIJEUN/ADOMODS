"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"
import { useT } from "@/lib/use-lang"

export function NotFoundPage() {
  const { t } = useT()
  return (
    <div className="flex flex-col items-center gap-3 py-24 text-center">
      <p className="text-5xl font-bold text-muted-foreground/50">404</p>
      <h1 className="text-2xl font-bold">{t("notFound.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("notFound.hint")}</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <Button asChild>
          <Link href="/">{t("common.allMods")}</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/developers">{t("common.developerList")}</Link>
        </Button>
      </div>
    </div>
  )
}
