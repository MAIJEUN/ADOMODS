import { type NextRequest, NextResponse } from "next/server"
import { discordLoginEnabled, discordRedirectUri, newState, STATE_COOKIE, sessionCookieOptions } from "@/lib/admin-auth"

// GET /api/admin/discord — sends the browser to Discord's login; Discord sends it back to ./callback
export async function GET(request: NextRequest) {
  if (!discordLoginEnabled()) return NextResponse.redirect(new URL("/admin?error=disabled", request.url), 303)
  const state = newState()
  const url = new URL("https://discord.com/oauth2/authorize")
  url.search = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID!,
    response_type: "code",
    scope: "identify",
    redirect_uri: discordRedirectUri(request.nextUrl.origin),
    state,
    prompt: "none",
  }).toString()
  const response = NextResponse.redirect(url, 303)
  response.cookies.set(STATE_COOKIE, state, sessionCookieOptions(600))
  return response
}
