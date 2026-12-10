import { type NextRequest, NextResponse } from "next/server"
import { fetchModVersionFromUpstream } from "@/lib/mods"
import { fetchModlistChangelog } from "@/lib/modlist"

// GET /api/mod-version?modlist=<slug>&version=<version> — that modlist.org version's changelog
async function modlistChangelog(slug: string, version: string | undefined, branch: string | undefined) {
  if (!/^[\w.-]{1,100}$/.test(slug) || !version || version.length > 50) {
    return NextResponse.json({ error: "slug and version are required" }, { status: 400 })
  }
  try {
    const changelog = await fetchModlistChangelog(slug, version, branch && /^[\w-]{1,40}$/.test(branch) ? branch : undefined)
    return NextResponse.json(
      { changelog },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
    )
  } catch (error) {
    console.error("modlist.org changelog fetch error:", error)
    return NextResponse.json({ error: "Failed to fetch changelog" }, { status: 502 })
  }
}

// GET /api/mod-version?name=<mod name>&version=<version> — one past version of a mod.
// Without version: the mod's latest entry, which carries the full version history.
export async function GET(request: NextRequest) {
  const modlist = request.nextUrl.searchParams.get("modlist")?.trim()
  if (modlist) {
    const params = request.nextUrl.searchParams
    return modlistChangelog(modlist, params.get("version")?.trim() || undefined, params.get("branch")?.trim() || undefined)
  }

  const name = request.nextUrl.searchParams.get("name")?.trim()
  const version = request.nextUrl.searchParams.get("version")?.trim()
  if (!name || name.length > 200 || (version && version.length > 50)) {
    return NextResponse.json({ error: "name is required" }, { status: 400 })
  }

  try {
    const mod = await fetchModVersionFromUpstream(name, version || undefined)
    if (!mod) return NextResponse.json({ error: "Version not found" }, { status: 404 })
    return NextResponse.json(mod, {
      // Published versions don't change; the latest entry may get a new version
      headers: {
        "Cache-Control": version
          ? "public, s-maxage=86400, stale-while-revalidate=604800"
          : "public, s-maxage=300, stale-while-revalidate=600",
      },
    })
  } catch (error) {
    console.error("Mod version fetch error:", error)
    const details = error instanceof Error ? error.message : String(error)
    return NextResponse.json({ error: "Failed to fetch version", details }, { status: 502 })
  }
}
