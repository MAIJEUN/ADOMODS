import { defaultSchema } from "rehype-sanitize"

// GitHub-flavored Markdown, as modlist.org descriptions and changelogs are written (the site renders them with
// marked + GFM and allows sanitized HTML). Bot descriptions use Discord's flavor instead (lib/discord-markdown).

interface MdNode {
  type: string
  value?: string
  children?: MdNode[]
  data?: { hProperties?: Record<string, unknown> }
}

export const ALERT_TYPES = ["note", "tip", "important", "warning", "caution"] as const
export type AlertType = (typeof ALERT_TYPES)[number]

const ALERT_MARKER = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/i

// "> [!NOTE]" quotes become GitHub's alert boxes: the marker is dropped and the quote tagged with its type
function markAlert(quote: MdNode) {
  const paragraph = quote.children?.[0]
  if (paragraph?.type !== "paragraph" || !paragraph.children) return
  const first = paragraph.children[0]
  if (first?.type !== "text" || first.value === undefined) return
  const match = ALERT_MARKER.exec(first.value)
  if (!match) return

  first.value = first.value.slice(match[0].length)
  if (!first.value) {
    paragraph.children.shift()
    // With line breaks on (changelogs), the newline after the marker is a break node
    if (paragraph.children[0]?.type === "break") paragraph.children.shift()
  }
  if (paragraph.children.length === 0) quote.children!.shift()
  quote.data = { ...quote.data, hProperties: { ...quote.data?.hProperties, dataAlert: match[1].toLowerCase() } }
}

function walk(node: MdNode) {
  for (const child of node.children ?? []) {
    if (child.type === "blockquote") markAlert(child)
    walk(child)
  }
}

export function remarkGithubAlerts() {
  return (tree: MdNode) => walk(tree)
}

// GitHub's own allowlist (hast-util-sanitize's default), plus the alert tag above
export const githubSanitizeSchema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    blockquote: [...(defaultSchema.attributes?.blockquote ?? []), "dataAlert"],
  },
}

// Relative links in a README point into its repository, as on GitHub
export function resolveRepoUrl(url: string | undefined, repo: string | undefined, kind: "link" | "image") {
  if (!url || !repo || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)) return url
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/#?]+)/i.exec(repo)
  if (!match) return url
  const [, owner, name] = match
  const path = url.replace(/^\.?\//, "")
  return kind === "image"
    ? `https://raw.githubusercontent.com/${owner}/${name.replace(/\.git$/, "")}/HEAD/${path}`
    : `https://github.com/${owner}/${name.replace(/\.git$/, "")}/blob/HEAD/${path}`
}
