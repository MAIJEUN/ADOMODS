import { type NextRequest, NextResponse } from "next/server"
import {
  adminDiscordIds,
  createSessionValue,
  discordLoginEnabled,
  discordRedirectUri,
  SESSION_COOKIE,
  sessionCookieOptions,
  STATE_COOKIE,
  statesMatch,
} from "@/lib/admin-auth"

// The Discord account that just logged in, from the one-time code Discord sent back
async function discordUserId(request: NextRequest, code: string): Promise<string | null> {
  const token = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID!,
      client_secret: process.env.DISCORD_CLIENT_SECRET!,
      grant_type: "authorization_code",
      code,
      redirect_uri: discordRedirectUri(request.nextUrl.origin),
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  })
  if (!token.ok) return null
  const { access_token } = (await token.json()) as { access_token?: string }
  if (!access_token) return null
  const user = await fetch("https://discord.com/api/v10/users/@me", {
    headers: { Authorization: `Bearer ${access_token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  })
  if (!user.ok) return null
  return ((await user.json()) as { id?: string }).id ?? null
}

// GET /api/admin/discord/callback?code=&state=
export async function GET(request: NextRequest) {
  const fail = (error: string) => {
    const response = NextResponse.redirect(new URL(`/admin?error=${error}`, request.url), 303)
    response.cookies.delete(STATE_COOKIE)
    return response
  }
  if (!discordLoginEnabled()) return fail("disabled")
  const params = request.nextUrl.searchParams
  if (!statesMatch(request.cookies.get(STATE_COOKIE)?.value, params.get("state"))) return fail("state")
  const code = params.get("code")
  if (!code) return fail("cancelled")

  const id = await discordUserId(request, code).catch(() => null)
  if (!id) return fail("discord")
  if (!adminDiscordIds().includes(id)) return fail("notadmin")

  const session = createSessionValue(`discord:${id}`)
  const response = NextResponse.redirect(new URL("/admin", request.url), 303)
  response.cookies.delete(STATE_COOKIE)
  response.cookies.set(SESSION_COOKIE, session.value, sessionCookieOptions(session.maxAge))
  return response
}
