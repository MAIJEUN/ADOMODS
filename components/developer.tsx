"use client"

import { useCallback, useMemo, useState } from "react"
import { HoverLink } from "@/components/hover-link"
import { proxyImage } from "@/lib/image-proxy"
import { getAvatarUrl, getDeveloperHref, getDisplayName, getModDevelopers, type DeveloperRef, type Mod } from "@/lib/mods"
import { useT } from "@/lib/use-lang"

const AVATAR_SIZES = {
  sm: "h-5 w-5 text-[10px]",
  md: "h-6 w-6 text-xs",
  lg: "h-20 w-20 text-3xl",
}

// The stored avatar first, then the current one from Discord (/api/avatar), then the initial. The stored
// avatar hash is from when the mod was posted and stops loading once the developer changes their avatar.
export function DeveloperAvatar({
  mod,
  size = "sm",
  className,
}: {
  mod: DeveloperRef
  size?: keyof typeof AVATAR_SIZES
  className?: string
}) {
  const sources = useMemo(() => {
    const stored = getAvatarUrl(mod)
    // Only Discord user IDs can be looked up (teams and modlist.org-only accounts can't)
    const current = mod.user && /^\d+$/.test(mod.user) ? `/api/avatar/${mod.user}` : null
    return [stored && proxyImage(stored), current].filter((src): src is string => !!src)
  }, [mod])
  const [failedSources, setFailedSources] = useState<string[]>([])
  const src = sources.find((candidate) => !failedSources.includes(candidate))
  const fail = useCallback(() => src && setFailedSources((failed) => [...failed, src]), [src])
  // An image that already failed before hydration doesn't fire onError again
  const ref = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0 && img.currentSrc) fail()
  }, [fail])
  const name = getDisplayName(mod) || "?"
  // Teams show their logo in a rounded square, people in a circle
  const sizeClass = `${AVATAR_SIZES[size]} ${mod.isTeam ? (size === "lg" ? "rounded-2xl" : "rounded-md") : "rounded-full"} ${className ?? ""}`

  if (!src) {
    return (
      <span
        aria-hidden
        className={`${sizeClass} inline-flex shrink-0 items-center justify-center bg-muted font-bold text-muted-foreground`}
      >
        {name.charAt(0).toUpperCase()}
      </span>
    )
  }

  return (
    <img
      key={src}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      className={`${sizeClass} shrink-0 border border-border object-cover bg-muted`}
      ref={ref}
      onError={fail}
    />
  )
}

export function DeveloperLink({ mod, className }: { mod: DeveloperRef; className?: string }) {
  const { t } = useT()
  const href = getDeveloperHref(mod)
  if (!href) return <span className={className}>{getDisplayName(mod)}</span>
  return (
    <HoverLink href={href} className={`hover:underline ${className ?? ""}`}>
      {getDisplayName(mod) || t("common.unknownDeveloper")}
    </HoverLink>
  )
}

// Avatars shown overlapping on a card before the rest are counted
const STACK_MAX = 3

// A mod's developers on a card: their avatars overlapping, the first one's name, and "+N" for the others
// (everyone is named in the tooltip)
export function DeveloperSummary({ mod, className }: { mod: Mod; className?: string }) {
  const developers = getModDevelopers(mod)
  const [first] = developers
  if (!first?.cachedUsername) return null
  const others = developers.length - 1
  return (
    <>
      <span
        className="flex shrink-0 items-center -space-x-1.5"
        title={developers.map(getDisplayName).filter(Boolean).join(", ")}
      >
        {developers.slice(0, STACK_MAX).map((dev, index) => (
          // Earlier developers sit on top
          <span key={dev.user ?? index} className="relative flex" style={{ zIndex: STACK_MAX - index }}>
            <DeveloperAvatar mod={dev} className={developers.length > 1 ? "ring-2 ring-card" : undefined} />
          </span>
        ))}
      </span>
      <DeveloperLink mod={first} className={className} />
      {others > 0 && <span className="shrink-0 text-muted-foreground">+{others}</span>}
    </>
  )
}
