import { type NextRequest, NextResponse } from "next/server"
import { getDiscordUserPatiently, isDiscordId } from "@/lib/discord-users"
import { getModDevelopers } from "@/lib/mods"
import { getModsSafe } from "@/lib/mods-server"

// GET /api/avatar/<Discord user ID> — redirects to the user's current Discord avatar. The avatar hash in
// the mod data is from when the mod was posted, so it breaks once the user changes their avatar; this
// asks Discord for the current one (needs DISCORD_BOT_TOKEN). Used when the stored avatar fails to load.

const notFound = () =>
  new NextResponse("Avatar not found", { status: 404, headers: { "Cache-Control": "public, s-maxage=3600" } })

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isDiscordId(id) || !process.env.DISCORD_BOT_TOKEN) return notFound()
  // Only people credited with a mod, so this can't be used to look up arbitrary Discord users
  if (!(await getModsSafe()).some((mod) => getModDevelopers(mod).some((dev) => dev.user === id))) return notFound()

  try {
    const user = await getDiscordUserPatiently(id)
    if (!user) return notFound()
    const { avatar } = user
    const url = avatar
      ? `https://cdn.discordapp.com/avatars/${id}/${avatar}.${avatar.startsWith("a_") ? "gif" : "png"}?size=128`
      : // Discord's default avatar for accounts without one
        `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id) >> BigInt(22)) % BigInt(6))}.png`
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "public, s-maxage=86400" } })
  } catch (error) {
    console.error("Avatar lookup error:", error)
    return new NextResponse("Avatar lookup failed", { status: 502, headers: { "Cache-Control": "no-store" } })
  }
}
