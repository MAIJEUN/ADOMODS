"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const ITERATIONS = 600_000
const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")

// Makes ADMIN_PASSWORD_HASH (and a fresh ADMIN_SESSION_SECRET) in the browser: the password itself never
// leaves this page. lib/admin-auth.ts checks it with the same PBKDF2 settings.
export function AdminSetup() {
  const [password, setPassword] = useState("")
  const [again, setAgain] = useState("")
  const [result, setResult] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const error =
    password && password.length < 12 ? "12자 이상으로 정해 주세요." : again && again !== password ? "두 번 입력한 값이 달라요." : null

  async function generate() {
    setBusy(true)
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16))
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, [
        "deriveBits",
      ])
      const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, key, 256)
      const hash = ["pbkdf2-sha256", ITERATIONS, b64url(salt), b64url(new Uint8Array(bits))].join("$")
      const secret = b64url(crypto.getRandomValues(new Uint8Array(32)))
      setResult(`ADMIN_PASSWORD_HASH=${hash}\nADMIN_SESSION_SECRET=${secret}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        비밀번호는 이 브라우저 안에서만 해시로 바뀌고 서버로 보내지지 않아요. 나온 두 줄을 Vercel 환경변수에 넣고 다시
        배포하면 돼요.
      </p>
      <Input type="password" autoComplete="new-password" placeholder="관리자 비밀번호 (12자 이상)" value={password} onChange={(e) => setPassword(e.target.value)} />
      <Input type="password" autoComplete="new-password" placeholder="한 번 더" value={again} onChange={(e) => setAgain(e.target.value)} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="button" disabled={busy || !!error || !password || password !== again} onClick={generate}>
        {busy ? "만드는 중…" : "환경변수 값 만들기"}
      </Button>
      {result && (
        <pre className="overflow-x-auto rounded-lg border bg-muted p-3 font-mono text-xs select-all whitespace-pre">{result}</pre>
      )}
    </div>
  )
}
