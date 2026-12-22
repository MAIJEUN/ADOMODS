"use client"

import { useMemo, type ComponentProps, type ReactNode } from "react"
import { Info, Lightbulb, MessageSquareWarning, OctagonAlert, TriangleAlert } from "lucide-react"
import ReactMarkdown, { type Components } from "react-markdown"
import rehypeRaw from "rehype-raw"
import rehypeSanitize from "rehype-sanitize"
import remarkBreaks from "remark-breaks"
import remarkGfm from "remark-gfm"
import { TextLink } from "@/components/mod-markdown"
import { ALERT_TYPES, githubSanitizeSchema, remarkGithubAlerts, resolveRepoUrl, type AlertType } from "@/lib/github-markdown"
import type { TranslationKey } from "@/lib/i18n"
import { proxyImage } from "@/lib/image-proxy"
import { useT } from "@/lib/use-lang"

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
