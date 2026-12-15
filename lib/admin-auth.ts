import { createHmac, pbkdf2, randomBytes, timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"

// The admin pages (/admin) are for the site owner only. Two ways in, no database:
// - Discord login (OAuth), allowed only for the Discord IDs in ADMIN_DISCORD_IDS
// - the admin password, for places where Discord can't be reached; only its PBKDF2 hash is configured
//   (ADMIN_PASSWORD_HASH, made in the browser on /admin while it isn't set, see components/admin-setup.tsx)
// Being logged in is a cookie signed with ADMIN_SESSION_SECRET; changing that secret logs everyone out.

export const SESSION_COOKIE = "adomods_admin"
export const STATE_COOKIE = "adomods_admin_state"
const SESSION_DAYS = 30

export interface AdminSession {
  // "discord:<id>" or "password"
  via: string
  exp: number
}

const secret = () => process.env.ADMIN_SESSION_SECRET || ""

// Without a session secret nobody can log in, whatever else is configured
export const adminEnabled = () => secret().length >= 32

export const discordLoginEnabled = () =>
  adminEnabled() && !!process.env.DISCORD_CLIENT_ID && !!process.env.DISCORD_CLIENT_SECRET && adminDiscordIds().length > 0

export const passwordLoginEnabled = () => adminEnabled() && !!parseHash(process.env.ADMIN_PASSWORD_HASH)

// Where Discord sends the browser back; has to be listed as a redirect in the Discord application
export const discordRedirectUri = (origin: string) => new URL("/api/admin/discord/callback", origin).toString()

export const adminDiscordIds = () =>
  (process.env.ADMIN_DISCORD_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^\d{15,21}$/.test(id))

const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url")

function safeEqual(a: string | Buffer, b: string | Buffer) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function createSessionValue(via: string): { value: string; maxAge: number } {
  const maxAge = SESSION_DAYS * 86400
  const payload = Buffer.from(JSON.stringify({ via, exp: Date.now() + maxAge * 1000 } satisfies AdminSession)).toString(
    "base64url",
  )
  return { value: `${payload}.${sign(payload)}`, maxAge }
}

export function readSessionValue(value: string | undefined): AdminSession | null {
  if (!value || !adminEnabled()) return null
  const [payload, signature] = value.split(".")
  if (!payload || !signature || !safeEqual(signature, sign(payload))) return null
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString()) as AdminSession
    return typeof session.exp === "number" && session.exp > Date.now() ? session : null
  } catch {
    return null
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  return readSessionValue((await cookies()).get(SESSION_COOKIE)?.value)
}

export const sessionCookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge,
})

// pbkdf2-sha256$<iterations>$<salt>$<hash>, salt and hash in base64url
export const HASH_PREFIX = "pbkdf2-sha256"
function parseHash(stored: string | undefined) {
  const parts = stored?.trim().split("$")
  if (!parts || parts.length !== 4 || parts[0] !== HASH_PREFIX) return null
  const iterations = Number(parts[1])
  const salt = Buffer.from(parts[2], "base64url")
  const hash = Buffer.from(parts[3], "base64url")
  if (!Number.isInteger(iterations) || iterations < 100_000 || salt.length < 16 || hash.length < 32) return null
  return { iterations, salt, hash }
}

export async function verifyPassword(password: string): Promise<boolean> {
  const stored = parseHash(process.env.ADMIN_PASSWORD_HASH)
  if (!stored || !password || password.length > 256) return false
  const derived = await new Promise<Buffer>((resolve, reject) =>
    pbkdf2(password.normalize("NFC"), stored.salt, stored.iterations, stored.hash.length, "sha256", (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  )
  return safeEqual(derived, stored.hash)
}

// Failed password attempts, per client and overall. Kept in memory, so it slows guessing on each server
// instance rather than stopping it everywhere; the password itself has to be long enough not to be guessed.
const WINDOW_MS = 15 * 60_000
const MAX_PER_CLIENT = 5
const MAX_OVERALL = 30
const failures = new Map<string, { count: number; until: number }>()

function bucket(key: string) {
  const now = Date.now()
  const entry = failures.get(key)
  if (!entry || entry.until < now) return { count: 0, until: now + WINDOW_MS }
  return entry
}

export const loginBlocked = (client: string) =>
  bucket(`client:${client}`).count >= MAX_PER_CLIENT || bucket("all").count >= MAX_OVERALL

export function recordFailure(client: string) {
  for (const key of [`client:${client}`, "all"]) {
    const entry = bucket(key)
    failures.set(key, { count: entry.count + 1, until: entry.until })
  }
  if (failures.size > 5000) failures.clear()
}

export const clearFailures = (client: string) => failures.delete(`client:${client}`)

export const newState = () => randomBytes(24).toString("base64url")
export const statesMatch = (a: string | undefined, b: string | null) => !!a && !!b && safeEqual(a, b)
