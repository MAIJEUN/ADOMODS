import { type NextRequest, NextResponse } from "next/server"
import { SESSION_COOKIE } from "@/lib/admin-auth"

// POST /api/admin/logout
export async function POST(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/admin", request.url), 303)
  response.cookies.delete(SESSION_COOKIE)
  return response
}
