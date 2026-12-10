"use client"

import { useMemo, useState, type ComponentProps, type ReactElement, type ReactNode } from "react"
import { Download, FileArchive, Info, Lightbulb, MessageSquareWarning, OctagonAlert, TriangleAlert } from "lucide-react"
import ReactMarkdown, { type Components } from "react-markdown"
import rehypeRaw from "rehype-raw"
import rehypeSanitize from "rehype-sanitize"
import remarkBreaks from "remark-breaks"
import remarkGfm from "remark-gfm"
import { proxyImage } from "@/lib/image-proxy"
import {
  DISCORD_EMOJI,
  discordEmojiUrl,
  getDiscordRemarkPlugins,
  preprocessDiscordMarkdown,
} from "@/lib/discord-markdown"
import { useT } from "@/lib/use-lang"
import { useImageFallback } from "@/components/use-image-fallback"
import { getUploaderName } from "@/lib/mentions"
import { developerPath } from "@/lib/mods"
import { getLinkPreview, openableHref, type LinkPreview } from "@/lib/link-preview"
import { ALERT_TYPES, githubSanitizeSchema, remarkGithubAlerts, resolveRepoUrl, type AlertType } from "@/lib/github-markdown"
import type { TranslationKey } from "@/lib/i18n"

export function ImageWithFallback({
  src,
  alt,
  className,
  fallbackHref,
}: {
  src?: string
  alt: string
  className?: string
  // Where the image can still be seen (e.g. the Discord message) when it can't be loaded here
  fallbackHref?: string | null
}) {
  const { failed, ref, onError } = useImageFallback()
  const { t } = useT()

  if (failed) {
    return (
      <span className="block text-sm text-muted-foreground">
        {t("detail.imageError")}
        {fallbackHref && (
          <>
            {" "}
            <a href={fallbackHref} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
              {t("detail.viewOnDiscord")}
            </a>
          </>
        )}
      </span>
    )
  }

  return (
    <img
      src={proxyImage(src)}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      ref={ref}
      onError={onError}
    />
  )
}

function Spoiler({ children }: { children?: ReactNode }) {
  const [revealed, setRevealed] = useState(false)
  const { t } = useT()

  if (revealed) return <span className="rounded bg-muted px-0.5">{children}</span>

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={t("md.spoiler")}
      className="cursor-pointer select-none rounded bg-muted-foreground px-0.5 text-transparent [&_*]:invisible"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        setRevealed(true)
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          setRevealed(true)
        }
      }}
    >
      {/* Hidden from screen readers too until revealed; the label says what the button does */}
      <span aria-hidden>{children}</span>
    </span>
  )
}

// <@id>: the uploader's name and profile when they uploaded a mod, otherwise the ID
function UserMention({ id, className, link = true }: { id: string; className?: string; link?: boolean }) {
  const name = getUploaderName(id)
  if (!name || !link) return <span className={className}>@{name ?? id}</span>
  return (
    <a href={developerPath(name)} className={`${className ?? ""} hover:underline`}>
      @{name}
    </a>
  )
}

// Discord-only elements produced by lib/discord-markdown
const discordSpan =
  (linkMentions: boolean): Components["span"] =>
  ({ node, className, children, ...props }) => {
    if (className?.includes("discord-spoiler")) return <Spoiler>{children}</Spoiler>
    const userId = (props as Record<string, unknown>)["data-user-id"]
    if (typeof userId === "string") return <UserMention id={userId} className={className} link={linkMentions} />
    return (
      <span className={className} {...props}>
        {children}
      </span>
    )
  }

const discordComponents: Components = {
  span: discordSpan(true),
  blockquote: ({ node, ...props }) => <blockquote className="border-l-4 border-border pl-3 my-1" {...props} />,
  hr: () => <hr className="my-3 border-border" />,
}

// Custom Discord emoji; shows :name: as text if the image can't be loaded (deleted emoji, bad ID)
function DiscordEmoji({ src, name }: { src?: string; name?: string }) {
  const { failed, ref, onError } = useImageFallback()
  if (failed || !src) return <span className="text-muted-foreground">{name}</span>
  return (
    <img
      src={proxyImage(src)}
      alt={name}
      title={name}
      loading="lazy"
      decoding="async"
      className="inline-block h-[1.2em] w-auto align-[-0.2em]"
      ref={ref}
      onError={onError}
    />
  )
}

const renderEmoji = (src: unknown, alt?: string) => (
  <DiscordEmoji src={typeof src === "string" ? src : undefined} name={alt} />
)

// Plain text (e.g. a mod name) with Discord custom emoji rendered as images
export function DiscordText({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(DISCORD_EMOJI)) {
    const [raw, animated, name, id] = match
    const index = match.index ?? 0
    if (index > last) parts.push(text.slice(last, index))
    parts.push(<DiscordEmoji key={index} src={discordEmojiUrl(id, !!animated)} name={`:${name}:`} />)
    last = index + raw.length
  }
  if (last === 0) return <>{text}</>
  parts.push(text.slice(last))
  return <>{parts}</>
}

// Underlined, not just colored, so links stand out in running text
function TextLink({ href, children }: { href?: string; children?: ReactNode }) {
  return (
    <a
      href={href && openableHref(href)}
      className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary break-all"
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  )
}

// Spans, not divs: links sit inside paragraphs
function LinkPreviewBlock({ preview, fallback }: { preview: LinkPreview; fallback: ReactElement }) {
  const { failed, ref, onError } = useImageFallback()
  const { t } = useT()
  const href = openableHref(preview.url)
  // Shown as the plain link when the image or video can't be loaded (expired or deleted)
  if (failed) return fallback

  if (preview.kind === "file") {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={preview.url}
        data-link-preview
        className="my-1 flex w-fit max-w-full items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2 hover:bg-muted"
      >
        <FileArchive aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{preview.fileName}</span>
          <span className="block truncate text-xs text-muted-foreground">{preview.host}</span>
        </span>
        <Download aria-hidden className="h-4 w-4 shrink-0 text-primary" />
      </a>
    )
  }

  return (
    <span data-link-preview className="my-2 block">
      {preview.kind === "image" ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="inline-block max-w-full">
          <img
            src={proxyImage(preview.url)}
            alt={t("detail.imageAlt")}
            loading="lazy"
            decoding="async"
            ref={ref}
            onError={onError}
            className="max-h-96 max-w-full rounded-md border border-border"
          />
        </a>
      ) : (
        // Through the re-signing redirect too: <video> follows it
        <video
          src={href}
          controls
          preload="metadata"
          onError={onError}
          className="max-h-96 max-w-full rounded-md border border-border"
        />
      )}
    </span>
  )
}

// Compact rendering for the card preview (inside a 2-line clamp); blocks become inline spans.
// Links and mentions are plain text here: clicking anywhere in the description opens the mod.
const previewMarkdownComponents: Components = {
  ...discordComponents,
  span: discordSpan(false),
  a: ({ children }) => <span>{children}</span>,
  p: ({ node, ...props }) => (
    <>
      <span {...props} />{" "}
    </>
  ),
  h1: ({ node, ...props }) => (
    <>
      <span className="font-semibold" {...props} />{" "}
    </>
  ),
  h2: ({ node, ...props }) => (
    <>
      <span className="font-semibold" {...props} />{" "}
    </>
  ),
  h3: ({ node, ...props }) => (
    <>
      <span className="font-semibold" {...props} />{" "}
    </>
  ),
  strong: ({ node, ...props }) => <strong className="font-semibold" {...props} />,
  em: ({ node, ...props }) => <em {...props} />,
  code: ({ node, ...props }) => <code className="bg-muted px-1 py-0.5 rounded text-xs" {...props} />,
  // Images would break the line clamp; they are shown in the detail dialog instead (custom emoji stay)
  img: ({ node, className, src, alt }) => (className?.includes("discord-emoji") ? renderEmoji(src, alt) : null),
}

const detailMarkdownComponents: Components = {
  ...discordComponents,
  h1: ({ node, ...props }) => <h1 className="text-2xl font-bold mt-4 mb-2" {...props} />,
  h2: ({ node, ...props }) => <h2 className="text-xl font-bold mt-3 mb-2" {...props} />,
  h3: ({ node, ...props }) => <h3 className="text-lg font-bold mt-3 mb-1" {...props} />,
  // A preview is a block of its own, so the line break after its URL would only add a gap
  p: ({ node, ...props }) => <p className="mb-2 break-words [&_[data-link-preview]+br]:hidden" {...props} />,
  ul: ({ node, ...props }) => <ul className="list-disc pl-5 mb-2 space-y-1" {...props} />,
  ol: ({ node, ...props }) => <ol className="list-decimal pl-6 mb-2 space-y-1" {...props} />,
  li: ({ node, ...props }) => <li className="break-words" {...props} />,
  // react-markdown v10 has no `inline` prop: block code is wrapped in <pre>, so style <pre> and
  // reset the inline <code> styles inside it
  pre: ({ node, ...props }) => (
    <pre
      className="bg-muted p-2 rounded text-sm overflow-x-auto mb-2 [&>code]:bg-transparent [&>code]:p-0 [&>code]:break-normal"
      {...props}
    />
  ),
  code: ({ node, ...props }) => <code className="bg-muted px-1.5 py-0.5 rounded text-sm break-all" {...props} />,
  a: ({ node, href, children }) => {
    const link = <TextLink href={href}>{children}</TextLink>
    // A bare URL to an image, video or file is shown as that instead of the address
    const text = node?.children.length === 1 && node.children[0].type === "text" ? node.children[0].value : null
    const preview = text !== null && text === href ? getLinkPreview(href) : null
    return preview ? <LinkPreviewBlock preview={preview} fallback={link} /> : link
  },
  img: ({ node, className, src, alt }) =>
    className?.includes("discord-emoji") ? (
      renderEmoji(src, alt)
    ) : (
      <ImageWithFallback
        src={typeof src === "string" ? src : undefined}
        alt={alt || ""}
        className="max-w-full h-auto rounded-lg border border-border shadow-sm"
      />
    ),
}

// Parsed card previews survive remounts (e.g. coming back from a developer page); keyed by language too
const previewCache = new Map<string, ReactElement>()
const PREVIEW_MAX_LINES = 8
const PREVIEW_MAX_CHARS = 400

export function DescriptionPreview({ description }: { description: string }) {
  const { lang } = useT()
  const cacheKey = `${lang}\n${description}`
  let preview = previewCache.get(cacheKey)
  if (preview === undefined) {
    // Only two lines are visible, so don't parse the whole description
    let source = description.split("\n", PREVIEW_MAX_LINES).join("\n")
    if (source.length > PREVIEW_MAX_CHARS) source = source.slice(0, PREVIEW_MAX_CHARS)
    preview = (
      <ReactMarkdown components={previewMarkdownComponents} remarkPlugins={getDiscordRemarkPlugins(lang)}>
        {preprocessDiscordMarkdown(source)}
      </ReactMarkdown>
    )
    previewCache.set(cacheKey, preview)
  }
  return preview
}

// Full description for the detail view
export function ModDescription({ description }: { description: string }) {
  const { lang } = useT()
  return (
    <ReactMarkdown components={detailMarkdownComponents} remarkPlugins={getDiscordRemarkPlugins(lang)}>
      {preprocessDiscordMarkdown(description)}
    </ReactMarkdown>
  )
}

// GitHub's alert boxes ("> [!NOTE]"), with GitHub's colors
const ALERTS: Record<AlertType, { label: TranslationKey; icon: typeof Info; color: string }> = {
  note: { label: "md.alertNote", icon: Info, color: "border-blue-500 [&>p:first-child]:text-blue-500" },
  tip: { label: "md.alertTip", icon: Lightbulb, color: "border-green-500 [&>p:first-child]:text-green-500" },
  important: { label: "md.alertImportant", icon: MessageSquareWarning, color: "border-violet-500 [&>p:first-child]:text-violet-500" },
  warning: { label: "md.alertWarning", icon: TriangleAlert, color: "border-amber-500 [&>p:first-child]:text-amber-500" },
  caution: { label: "md.alertCaution", icon: OctagonAlert, color: "border-red-500 [&>p:first-child]:text-red-500" },
}

function Alert({ type, children }: { type: AlertType; children?: ReactNode }) {
  const { t } = useT()
  const { label, icon: Icon, color } = ALERTS[type]
  return (
    <div className={`my-3 border-l-4 py-1 pl-4 ${color}`}>
      <p className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <Icon aria-hidden className="h-4 w-4" />
        {t(label)}
      </p>
      <div className="[&>:last-child]:mb-0">{children}</div>
    </div>
  )
}

// HTML's align attribute (centered README headers), as a class
const alignClass = (align: unknown) =>
  align === "center" ? "text-center" : align === "right" ? "text-right" : align === "left" ? "text-left" : ""

type WithAlign<T extends keyof React.JSX.IntrinsicElements> = ComponentProps<T> & { align?: string; node?: unknown }

function githubComponents(repo?: string): Components {
  const heading =
    (Tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6", className: string) =>
    ({ node, align, ...props }: WithAlign<typeof Tag>) => <Tag className={`${className} ${alignClass(align)}`} {...props} />
  return {
    h1: heading("h1", "mt-5 mb-3 border-b border-border pb-2 text-2xl font-bold"),
    h2: heading("h2", "mt-5 mb-2 border-b border-border pb-1.5 text-xl font-bold"),
    h3: heading("h3", "mt-4 mb-2 text-lg font-bold"),
    h4: heading("h4", "mt-3 mb-1.5 font-bold"),
    h5: heading("h5", "mt-3 mb-1 text-sm font-bold"),
    h6: heading("h6", "mt-3 mb-1 text-sm font-bold text-muted-foreground"),
    p: ({ node, align, ...props }: WithAlign<"p">) => <p className={`mb-3 break-words ${alignClass(align)}`} {...props} />,
    div: ({ node, align, ...props }: WithAlign<"div">) => <div className={alignClass(align)} {...props} />,
    ul: ({ node, className, ...props }) => (
      <ul
        className={`mb-3 space-y-1 pl-5 ${className?.includes("contains-task-list") ? "list-none pl-1" : "list-disc"}`}
        {...props}
      />
    ),
    ol: ({ node, ...props }) => <ol className="mb-3 list-decimal space-y-1 pl-6" {...props} />,
    li: ({ node, ...props }) => <li className="break-words [&>input]:mr-2 [&>input]:align-middle" {...props} />,
    blockquote: ({ node, ...props }) => {
      const alert = (props as Record<string, unknown>)["data-alert"]
      if (typeof alert === "string" && (ALERT_TYPES as readonly string[]).includes(alert)) {
        return <Alert type={alert as AlertType}>{props.children}</Alert>
      }
      return <blockquote className="my-3 border-l-4 border-border pl-4 text-muted-foreground" {...props} />
    },
    hr: () => <hr className="my-5 border-border" />,
    pre: ({ node, ...props }) => (
      <pre
        className="mb-3 overflow-x-auto rounded-md bg-muted p-3 text-sm [&>code]:break-normal [&>code]:bg-transparent [&>code]:p-0"
        {...props}
      />
    ),
    code: ({ node, ...props }) => <code className="break-all rounded bg-muted px-1.5 py-0.5 text-sm" {...props} />,
    table: ({ node, ...props }) => (
      <div className="mb-3 overflow-x-auto">
        <table className="w-full border-collapse text-sm" {...props} />
      </div>
    ),
    th: ({ node, align, style, ...props }: WithAlign<"th">) => (
      <th
        className="border border-border bg-muted/50 px-3 py-1.5 font-semibold"
        style={{ ...style, textAlign: (align as "left" | "center" | "right" | undefined) ?? style?.textAlign }}
        {...props}
      />
    ),
    td: ({ node, align, style, ...props }: WithAlign<"td">) => (
      <td
        className="border border-border px-3 py-1.5"
        style={{ ...style, textAlign: (align as "left" | "center" | "right" | undefined) ?? style?.textAlign }}
        {...props}
      />
    ),
    details: ({ node, ...props }) => <details className="mb-3 rounded-md border border-border px-3 py-2" {...props} />,
    summary: ({ node, ...props }) => <summary className="cursor-pointer font-medium" {...props} />,
    a: ({ node, href, children }) => <TextLink href={resolveRepoUrl(href, repo, "link")}>{children}</TextLink>,
    // Badges and banners sit inline, at the size they were given
    img: ({ node, src, alt, width, height }) => (
      <img
        src={proxyImage(resolveRepoUrl(typeof src === "string" ? src : undefined, repo, "image"))}
        alt={alt || ""}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        className="inline-block h-auto max-w-full align-middle"
      />
    ),
  }
}

// modlist.org descriptions and changelogs: GitHub-flavored Markdown with (sanitized) HTML. `breaks` turns
// single newlines into line breaks, as modlist.org shows changelogs; `repo` resolves relative links.
export function GithubMarkdown({ text, repo, breaks }: { text: string; repo?: string; breaks?: boolean }) {
  const components = useMemo(() => githubComponents(repo), [repo])
  return (
    <ReactMarkdown
      components={components}
      remarkPlugins={breaks ? [remarkGfm, remarkBreaks, remarkGithubAlerts] : [remarkGfm, remarkGithubAlerts]}
      rehypePlugins={[rehypeRaw, [rehypeSanitize, githubSanitizeSchema]]}
    >
      {text}
    </ReactMarkdown>
  )
}
