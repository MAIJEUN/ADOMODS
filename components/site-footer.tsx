"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Check, Copy, Database, Github, History, List, MessageCircle } from "lucide-react"
import { useT } from "@/lib/use-lang"
import { Wordmark } from "@/components/wordmark"

const DISCORD_CONTACT = "maijeun"
const GITHUB_URL = "https://github.com/MAIJEUN/ADOMODS"
const DATA_URL = "https://bot.adofai.gg/api/mods/"
const MODLIST_URL = "https://modlist.org"
const LEGACY_URL = "https://legacy.adomods.org"

// Discord handles can't be linked to without the user ID, so the handle is copied instead
function DiscordContact() {
  const { t } = useT()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <button
      type="button"
      title={t("footer.copyHandle")}
      data-track="copy-discord-handle"
      className="inline-flex items-center gap-1.5 text-foreground hover:underline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(DISCORD_CONTACT)
          setCopied(true)
        } catch {
          // Clipboard blocked; the handle is still visible
        }
      }}
    >
      @{DISCORD_CONTACT}
      {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5 opacity-60" />}
      {copied && <span className="text-xs text-primary">{t("detail.copied")}</span>}
    </button>
  )
}

const linkClass = "inline-flex items-center gap-1.5 text-foreground hover:underline"

// About / contact / links columns; used by the page footer and the bottom info panel
export function FooterSections({ className }: { className?: string }) {
  const { t } = useT()

  return (
    <div className={`grid gap-8 text-sm sm:grid-cols-3 ${className ?? ""}`}>
      <div className="space-y-2">
        <p className="font-semibold">
          <Wordmark />
        </p>
        <p className="text-muted-foreground">{t("footer.about")}</p>
      </div>

      <div className="space-y-2">
        <p className="font-semibold">{t("footer.contact")}</p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
          <MessageCircle className="h-4 w-4" />
          {t("footer.discord")}
          <DiscordContact />
        </p>
        <p className="text-muted-foreground">{t("footer.contactHint")}</p>
      </div>

      <div className="space-y-2">
        <p className="font-semibold">{t("footer.links")}</p>
        <ul className="space-y-1.5">
          <li>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
              <Github className="h-4 w-4" />
              {t("footer.source")}
            </a>
          </li>
          <li>
            <a href={DATA_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
              <Database className="h-4 w-4" />
              {t("footer.data")}
            </a>
          </li>
          <li>
            <a href={MODLIST_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
              <Database className="h-4 w-4" />
              {t("footer.dataModlist")}
            </a>
          </li>
          <li>
            <Link href="/mods" className={linkClass}>
              <List className="h-4 w-4" />
              {t("index.title")}
            </Link>
          </li>
          <li>
            <a href={LEGACY_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
              <History className="h-4 w-4" />
              {t("footer.legacy")}
            </a>
          </li>
        </ul>
      </div>
    </div>
  )
}

export const SITE_FOOTER_ID = "site-footer"

export function SiteFooter() {
  const { t } = useT()

  return (
    <footer id={SITE_FOOTER_ID} className="border-t border-border mt-16" data-track-area="footer">
      <FooterSections className="mx-auto w-full max-w-[87.5rem] px-4 sm:px-6 py-10" />

      <div className="border-t border-border">
        {/* Extra bottom space on phones so the back-to-top button doesn't cover the text */}
        <p className="mx-auto w-full max-w-[87.5rem] px-4 sm:px-6 pt-4 pb-20 text-center text-xs text-muted-foreground sm:pb-4">
          {t("footer.disclaimer")}
        </p>
      </div>
    </footer>
  )
}
