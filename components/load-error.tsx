"use client"

import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useT } from "@/lib/use-lang"

export function LoadError({ onRetry, page }: { onRetry: () => void; page?: boolean }) {
  const { t } = useT()
  return (
    <Card role="alert">
      <CardHeader>
        <CardTitle>{t("common.error")}</CardTitle>
        <CardDescription>{t(page ? "common.pageError" : "common.loadError")}</CardDescription>
        <div className="pt-2">
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t("common.retry")}
          </Button>
        </div>
      </CardHeader>
    </Card>
  )
}
