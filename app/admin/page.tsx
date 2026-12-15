import type { Metadata } from "next"
import Link from "next/link"
import type { ReactNode } from "react"
import { AdminSetup } from "@/components/admin-setup"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { adminEnabled, discordLoginEnabled, getAdminSession, passwordLoginEnabled } from "@/lib/admin-auth"
import { getAdminStats, type AdminStats, type SourceCheck } from "@/lib/admin-stats"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "관리자",
  robots: { index: false, follow: false },
}

const ERRORS: Record<string, string> = {
  password: "비밀번호가 맞지 않아요.",
  blocked: "실패가 너무 많아요. 15분 뒤에 다시 시도해 주세요.",
  disabled: "이 로그인 방식은 설정되어 있지 않아요.",
  forbidden: "이 사이트의 로그인 폼에서만 로그인할 수 있어요.",
  state: "로그인 요청이 만료됐어요. 다시 시도해 주세요.",
  cancelled: "디스코드 로그인이 취소됐어요.",
  discord: "디스코드에서 계정 정보를 받지 못했어요.",
  notadmin: "관리자로 등록된 디스코드 계정이 아니에요.",
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  const session = await getAdminSession()
  if (!session) return <AdminLogin error={error ? (ERRORS[error] ?? "로그인하지 못했어요.") : undefined} />
  return <AdminDashboard stats={await getAdminStats()} via={session.via} />
}

function AdminLogin({ error }: { error?: string }) {
  const discord = discordLoginEnabled()
  const password = passwordLoginEnabled()
  return (
    <div className="mx-auto max-w-sm space-y-6 py-12">
      <h1 className="text-2xl font-bold">관리자</h1>
      {error && <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {discord && (
        <Button asChild className="w-full">
          <a href="/api/admin/discord">디스코드로 로그인</a>
        </Button>
      )}
      {password && (
        <form action="/api/admin/login" method="post" className="space-y-3">
          {discord && <p className="text-center text-xs text-muted-foreground">또는</p>}
          <Input type="password" name="password" autoComplete="current-password" placeholder="관리자 비밀번호" required />
          <Button type="submit" variant={discord ? "outline" : "default"} className="w-full">
            비밀번호로 로그인
          </Button>
        </form>
      )}
      {!adminEnabled() || !password ? (
        <section className="space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">비밀번호 로그인 설정</h2>
          <AdminSetup />
        </section>
      ) : null}
    </div>
  )
}

const number = (n: number) => n.toLocaleString("ko-KR")
const dateTime = (t?: number) =>
  t ? new Date(t).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }) : "—"
const ago = (t?: number) => {
  if (!t) return ""
  const minutes = Math.round((Date.now() - t) / 60_000)
  if (minutes < 60) return `${minutes}분 전`
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}시간 전`
  return `${Math.round(minutes / 1440)}일 전`
}

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border bg-card p-4 ${className ?? ""}`}>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

function ModLink({ href, children }: { href: string; children: ReactNode }) {
  return href.startsWith("/") ? (
    <Link href={href} className="hover:underline">
      {children}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" className="hover:underline">
      {children} ↗
    </a>
  )
}

function Ranked({ rows, numbered = true }: { rows: { key: string; label: ReactNode; value: string }[]; numbered?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">없음</p>
  return (
    <ol className="space-y-1.5 text-sm">
      {rows.map((row, i) => (
        <li key={row.key} className="flex items-baseline gap-2">
          {numbered && <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span>}
          <span className="min-w-0 flex-1 truncate">{row.label}</span>
          <span className="shrink-0 tabular-nums text-muted-foreground">{row.value}</span>
        </li>
      ))}
    </ol>
  )
}

function Status({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${ok ? "" : "text-destructive"}`}>
      <span aria-hidden>{ok ? "●" : "▲"}</span>
      {children}
    </span>
  )
}

function SourceRow({ name, check }: { name: string; check: SourceCheck }) {
  const behind = check.liveCount !== undefined && check.liveCount !== check.cachedCount
  return (
    <div className="space-y-1 border-b pb-3 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">{name}</span>
        <Status ok={check.ok}>
          {check.ok ? "정상" : `오류${check.status ? ` ${check.status}` : ""}`} · {number(check.ms)}ms
        </Status>
      </div>
      <p className="text-xs text-muted-foreground">
        지금 원본 {check.liveCount !== undefined ? `${number(check.liveCount)}개` : "—"} · 사이트 캐시 {number(check.cachedCount)}개
        {behind && " (다음 갱신 때 반영)"}
      </p>
      <p className="text-xs text-muted-foreground">
        원본 최근 갱신 {dateTime(check.newest)}
      </p>
      {check.error && <p className="text-xs break-all text-destructive">{check.error}</p>}
    </div>
  )
}

// Version uploads per month: one series, so one color; the busiest month is labeled, the rest on hover
function MonthlyUploads({ months }: { months: AdminStats["months"] }) {
  const max = Math.max(1, ...months.map((m) => m.count))
  const peak = months.findIndex((m) => m.count === max)
  return (
    <div>
      <div className="flex h-36 items-end gap-0.5 border-b border-border/60" role="img" aria-label="월별 버전 업로드 수">
        {months.map((m, i) => (
          <div key={m.label} className="group relative flex h-full flex-1 flex-col justify-end" title={`${m.label}: ${m.count}개`}>
            <span
              className={`mb-1 text-center text-[10px] tabular-nums text-muted-foreground ${i === peak ? "" : "opacity-0 group-hover:opacity-100"}`}
            >
              {m.count}
            </span>
            <div
              className="mx-auto w-full max-w-6 rounded-t bg-primary/80 group-hover:bg-primary"
              style={{ height: `${(m.count / max) * 100}%`, minHeight: m.count ? 2 : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5">
        {months.map((m, i) => (
          <span key={m.label} className="flex-1 text-center text-[10px] text-muted-foreground tabular-nums">
            {i === 0 || m.label.endsWith(".1") ? m.label : m.label.split(".")[1]}
          </span>
        ))}
      </div>
    </div>
  )
}

function AdminDashboard({ stats, via }: { stats: AdminStats; via: string }) {
  const { totals, health } = stats
  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">통계</h1>
          <p className="text-xs text-muted-foreground">
            {dateTime(stats.generatedAt)} 기준 · {via === "password" ? "비밀번호" : "디스코드"}로 로그인함
          </p>
        </div>
        <form action="/api/admin/logout" method="post">
          <Button type="submit" variant="outline" size="sm">
            로그아웃
          </Button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="목록에 보이는 모드" value={number(totals.listed)} note={`숨김·미완성 ${number(totals.unlisted)}개`} />
        <Tile label="개발자" value={number(totals.developers)} note={`팀 ${number(totals.teams)}개`} />
        <Tile label="최근 업데이트" value={`${number(totals.updated7)} / ${number(totals.updated30)}`} note="7일 / 30일" />
        <Tile label="modlist 총 다운로드" value={number(totals.modlistDownloads)} note={`버전 ${number(totals.versions)}개`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="출처">
          <Ranked
            numbered={false}
            rows={[
              { key: "d", label: "ADOFAI.gg만", value: number(totals.discordOnly) },
              { key: "m", label: "modlist만", value: number(totals.modlistOnly) },
              { key: "b", label: "양쪽 다", value: number(totals.both) },
              { key: "s", label: "└ 그중 modlist 데이터로 표시", value: number(totals.shownWithModlist) },
            ]}
          />
        </Section>
        <Section title="월별 버전 업로드 (최근 12개월)" className="lg:col-span-2">
          <MonthlyUploads months={stats.months} />
        </Section>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Section title="최근 업데이트">
          <Ranked
            rows={stats.recent.map((mod) => ({
              key: mod.href,
              label: (
                <>
                  <ModLink href={mod.href}>{mod.name}</ModLink>{" "}
                  <span className="text-xs text-muted-foreground">
                    {mod.version} · {mod.source}
                  </span>
                </>
              ),
              value: ago(mod.uploaded),
            }))}
          />
        </Section>
        <Section title="modlist 다운로드 순위">
          <Ranked
            rows={stats.downloads.map((mod) => ({
              key: mod.href,
              label: (
                <>
                  <ModLink href={mod.href}>{mod.name}</ModLink>
                  {mod.featured && <span className="ml-1 text-xs text-muted-foreground">★추천</span>}
                </>
              ),
              value: number(mod.downloads),
            }))}
          />
        </Section>
        <Section title="모드가 많은 개발자">
          <Ranked
            rows={stats.topDevelopers.map((dev) => ({
              key: dev.href,
              label: (
                <>
                  <ModLink href={dev.href}>{dev.name}</ModLink>
                  {dev.isTeam && <span className="ml-1 text-xs text-muted-foreground">팀</span>}
                </>
              ),
              value: `${dev.mods}개`,
            }))}
          />
        </Section>
        <Section title="다른 모드가 많이 필요로 하는 모드">
          <Ranked
            rows={stats.needed.map((dep) => ({
              key: dep.href,
              label: <ModLink href={dep.href}>{dep.name}</ModLink>,
              value: `${dep.count}개`,
            }))}
          />
        </Section>
        <Section title="운영 상태" className="md:col-span-2">
          <div className="space-y-3 text-sm">
            <SourceRow name="ADOFAI.gg 봇 API" check={health.bot} />
            <SourceRow name="modlist.org API" check={health.modlist} />
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <p className="font-medium">디스코드 닉네임</p>
                <p className="text-xs text-muted-foreground">
                  {health.discord.enabled ? (
                    <>
                      디스코드 사용자 {number(health.discord.people)}명 중 {number(health.discord.withNickname)}명 표시
                      (나머지는 닉네임이 없거나 조회 실패)
                    </>
                  ) : (
                    <Status ok={false}>DISCORD_BOT_TOKEN 없음</Status>
                  )}
                </p>
              </div>
              <div>
                <p className="font-medium">번역</p>
                <p className="text-xs text-muted-foreground">
                  <Status ok={health.translation}>{health.translation ? "켜짐" : "꺼짐 (ANTHROPIC_API_KEY 없음)"}</Status>
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="font-medium">배포</p>
                <p className="text-xs break-all text-muted-foreground">
                  {health.deployment.env}
                  {health.deployment.commit && ` · ${health.deployment.commit}`}
                  {health.deployment.message && ` · ${health.deployment.message}`}
                  {health.deployment.region && ` · ${health.deployment.region}`}
                </p>
              </div>
            </div>
          </div>
        </Section>
      </div>
    </div>
  )
}
