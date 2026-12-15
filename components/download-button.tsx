"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Download, ExternalLink, FileArchive, Loader2 } from "lucide-react"
import { formatFileSize, getDownloadPlan, type DownloadNote, type ResolvedDownload } from "@/lib/download"
import type { TranslationKey } from "@/lib/i18n"
import { trackOnce } from "@/lib/track"
import { useT } from "@/lib/use-lang"

const NOTE_KEYS: Record<DownloadNote, TranslationKey> = {
  failed: "download.failed",
  noAssets: "download.noAssets",
  noReleases: "download.noReleases",
  emptyFolder: "download.emptyFolder",
  noLink: "download.noLink",
}

// One lookup per link per page session; failures are retried on the next click
const resolveCache = new Map<string, Promise<ResolvedDownload>>()

function resolve(url: string, version?: string) {
  const key = version ? `${url}\n${version}` : url
  let pending = resolveCache.get(key)
  if (!pending) {
    const query = new URLSearchParams({ url })
    if (version) query.set("version", version)
    pending = fetch(`/api/resolve-download?${query}`)
      .then((res) => res.json())
      .then((data: ResolvedDownload) => (Array.isArray(data?.files) ? data : Promise.reject()))
      .catch((): ResolvedDownload => {
        resolveCache.delete(key)
        return { files: [], sourceUrl: url, note: "failed" }
      })
    resolveCache.set(key, pending)
  }
  return pending
}

export function DownloadButton({
  url,
  version,
  className,
  external,
  size,
  label: text,
  iconOnly,
  trackMod,
}: {
  url?: string
  // For a past version: release links resolve to that version's release instead of the latest
  version?: string
  className?: string
  external?: boolean
  size?: "default" | "lg"
  // Replaces the default "Download" text
  label?: string
  // A small outlined icon button; the text becomes its accessible name and tooltip
  iconOnly?: boolean
  // The mod's page key, to count the click (lib/track.ts)
  trackMod?: string
}) {
  const [loading, setLoading] = useState(false)
  const [picker, setPicker] = useState<ResolvedDownload | null>(null)
  const { t } = useT()
  const plan = getDownloadPlan(url)
  if (!plan) return null
  const countClick = () => trackMod && trackOnce(`dl:${trackMod}:${version ?? ""}`, { type: "dl", mod: trackMod })

  const name = text ?? t("download.button")
  const icon = loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />
  const buttonProps = iconOnly
    ? ({ variant: "outline", size: "icon-sm", "aria-label": name, title: name } as const)
    : { size }
  const label = iconOnly ? (
    icon
  ) : (
    <>
      {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
      {text ?? t("download.button")}
      {external && <ExternalLink className="ml-2 h-3 w-3" />}
    </>
  )

  if (plan.kind !== "resolve") {
    return (
      <Button {...buttonProps} className={className} asChild>
        <a href={plan.url} target="_blank" rel="noopener noreferrer" onClick={countClick} data-track-area="download">
          {label}
        </a>
      </Button>
    )
  }

  const prefetch = () => void resolve(plan.url, version)

  const handleClick = async () => {
    countClick()
    setLoading(true)
    const result = await resolve(plan.url, version)
    setLoading(false)
    // A single file downloads right away; popup blockers can still stop it, then the picker is the fallback.
    // (No "noopener" feature: with it window.open always returns null, so a block couldn't be detected.)
    if (result.files.length === 1) {
      const opened = window.open(result.files[0].url, "_blank")
      if (opened) {
        opened.opener = null
        return
      }
    }
    setPicker(result)
  }

  return (
    <>
      <Button
        {...buttonProps}
        className={className}
        disabled={loading}
        onClick={handleClick}
        onPointerEnter={prefetch}
        onFocus={prefetch}
      >
        {label}
      </Button>

      <Dialog open={picker !== null} onOpenChange={(open) => !open && setPicker(null)}>
        {picker && (
          <DialogContent className="sm:max-w-lg max-h-[80vh] flex flex-col" data-track-area="download-picker">
            <DialogHeader>
              <DialogTitle>{picker.files.length > 0 ? t("download.pick") : t("download.notFound")}</DialogTitle>
              <DialogDescription>
                {picker.title
                  ? `${picker.title}${picker.prerelease ? ` (${t("download.prerelease")})` : ""}`
                  : picker.files.length > 0
                    ? t("download.pickHint")
                    : t("download.notFoundHint")}
              </DialogDescription>
            </DialogHeader>

            {picker.note && NOTE_KEYS[picker.note] && (
              <p className="text-sm text-muted-foreground">{t(NOTE_KEYS[picker.note])}</p>
            )}

            {picker.files.length > 0 && (
              <ul className="-mx-2 flex-1 space-y-1 overflow-y-auto">
                {picker.files.map((file) => (
                  <li key={file.url}>
                    <a
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setPicker(null)}
                      className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted"
                    >
                      <FileArchive className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
                      {formatFileSize(file.size) && (
                        <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(file.size)}</span>
                      )}
                      <Download className="h-4 w-4 shrink-0 text-primary" />
                    </a>
                  </li>
                ))}
              </ul>
            )}

            <DialogFooter>
              <Button variant="outline" asChild>
                <a href={picker.sourceUrl} target="_blank" rel="noopener noreferrer">
                  {t("download.openSource")}
                  <ExternalLink className="ml-2 h-3 w-3" />
                </a>
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}
