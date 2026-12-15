import { type NextRequest, NextResponse } from "next/server"
import {
  clearFailures,
  createSessionValue,
  loginBlocked,
  passwordLoginEnabled,
  recordFailure,
  SESSION_COOKIE,
  sessionCookieOptions,
  verifyPassword,
} from "@/lib/admin-auth"

const clientOf = (request: NextRequest) =>
  request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown"

const back = (request: NextRequest, error?: string) =>
  NextResponse.redirect(new URL(error ? `/admin?error=${error}` : "/admin", request.url), 303)

// POST /api/admin/login (form: password) — the admin password login, for where Discord can't be reached
export async function POST(request: NextRequest) {
  if (!passwordLoginEnabled()) return back(request, "disabled")
  // Only this site's own login form
  const site = request.headers.get("sec-fetch-site")
  if (site && site !== "same-origin") return back(request, "forbidden")

  const client = clientOf(request)
  if (loginBlocked(client)) return back(request, "blocked")

  const form = await request.formData().catch(() => null)
  const password = form?.get("password")
  if (typeof password !== "string" || !(await verifyPassword(password))) {
    recordFailure(client)
    // Slows down guessing a little more
    await new Promise((resolve) => setTimeout(resolve, 500))
    return back(request, "password")
  }

  clearFailures(client)
  const session = createSessionValue("password")
  const response = back(request)
  response.cookies.set(SESSION_COOKIE, session.value, sessionCookieOptions(session.maxAge))
  return response
}
