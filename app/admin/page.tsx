import type { Metadata } from "next"
import Link from "next/link"
import type { ReactNode } from "react"
import { AdminSetup } from "@/components/admin-setup"
import { AdminTimezone } from "@/components/admin-timezone"
import { TIMEZONE_COOKIE } from "@/lib/timezone-cookie"
import { cookies } from "next/headers"
import { validTimeZone } from "@/lib/stats"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { adminEnabled, discordLoginEnabled, getAdminSession, passwordLoginEnabled } from "@/lib/admin-auth"
import { getAdminStats, getSiteStats, type AdminStats, type SiteStats, type SourceCheck } from "@/lib/admin-stats"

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

const RANGES = [1, 7, 30, 90]

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string; range?: string }> }) {
  const { error, range } = await searchParams
  const session = await getAdminSession()
  if (!session) return <AdminLogin error={error ? (ERRORS[error] ?? "로그인하지 못했어요.") : undefined} />
  const days = RANGES.includes(Number(range)) ? Number(range) : 30
  // The device's timezone (components/admin-timezone.tsx); Korea's until the page has told us
  const deviceZone = validTimeZone(decodeURIComponent((await cookies()).get(TIMEZONE_COOKIE)?.value ?? ""))
  const timeZone = deviceZone ?? "Asia/Seoul"
  const [stats, site] = await Promise.all([getAdminStats(), getSiteStats(days, timeZone)])
  return (
    <>
      <AdminTimezone current={deviceZone} />
      <AdminDashboard stats={stats} site={site} days={days} via={session.via} timeZone={timeZone} />
    </>
  )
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
const dateTime = (t: number | undefined, timeZone: string) =>
  t ? new Date(t).toLocaleString("ko-KR", { timeZone, dateStyle: "medium", timeStyle: "short" }) : "—"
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

function SourceRow({ name, check, timeZone }: { name: string; check: SourceCheck; timeZone: string }) {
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
        원본 최근 갱신 {dateTime(check.newest, timeZone)}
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

function AdminDashboard({
  stats,
  site,
  days,
  via,
  timeZone,
}: {
  stats: AdminStats
  site: SiteStats
  days: number
  via: string
  timeZone: string
}) {
  const { totals, health } = stats
  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">통계</h1>
          <p className="text-xs text-muted-foreground">
            {dateTime(stats.generatedAt, timeZone)} 기준 ({timeZone}) · {via === "password" ? "비밀번호" : "디스코드"}로 로그인함
          </p>
        </div>
        <form action="/api/admin/logout" method="post">
          <Button type="submit" variant="outline" size="sm">
            로그아웃
          </Button>
        </form>
      </div>

      <SiteStatsSection site={site} days={days} />

      <h2 className="pt-4 text-lg font-bold">모드 데이터</h2>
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
            <SourceRow name="ADOFAI.gg 봇 API" check={health.bot} timeZone={timeZone} />
            <SourceRow name="modlist.org API" check={health.modlist} timeZone={timeZone} />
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
              <div>
                <p className="font-medium">사이트 집계 저장소</p>
                <p className="text-xs text-muted-foreground">
                  <Status ok={health.counting}>{health.counting ? "Upstash Redis 연결됨" : "연결 안 됨"}</Status>
                </p>
              </div>
              <div>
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

const LANG_NAMES: Record<string, string> = { ko: "한국어", en: "English", zh: "中文", ja: "日本語", fr: "Français" }
const CLICK_NAMES: Record<string, string> = {
  "copy-link": "링크 복사",
  "copy-discord-handle": "디스코드 아이디 복사",
  "info-tab": "정보 탭 열기",
  translate: "번역 버튼",
  branch: "브랜치 선택",
  "version-select": "버전 선택 열기",
  "version-latest": "최신 버전으로",
  "source-picker": "소스 저장소 목록",
  "search-clear": "검색어 지우기",
  "filter-favorites": "별표 필터",
  "filter-source": "출처 필터",
  "filter-developer": "개발자 필터",
  "filter-developer-clear": "개발자 필터 해제",
  "filter-reset": "필터 초기화",
  sort: "모드 정렬",
  "dev-sort": "개발자 정렬",
  "scroll-top": "맨 위로",
  back: "뒤로",
  "scroll-arrow": "가로 스크롤 화살표",
}
const AREA_NAMES: Record<string, string> = {
  description: "모드 설명 안 링크",
  changelog: "변경 내역 안 링크",
  "detail-links": "상세 페이지 링크 목록",
  download: "다운로드 버튼",
  "download-picker": "다운로드 파일 선택",
  footer: "푸터",
  "info-tab": "정보 탭",
  home: "홈 (기타)",
  mods: "모드 목록 (기타)",
  mod: "모드 상세 (기타)",
  developers: "개발자 목록 (기타)",
  developer: "개발자 페이지 (기타)",
  other: "기타",
}
const DEVICE_NAMES: Record<string, string> = { mobile: "모바일", desktop: "데스크톱", tablet: "태블릿" }
const regionNames = new Intl.DisplayNames(["ko"], { type: "region" })
const countryName = (code: string) => {
  try {
    return code === "??" ? "알 수 없음" : (regionNames.of(code) ?? code)
  } catch {
    return code
  }
}

const PAGE_NAMES: Record<string, string> = {
  home: "홈",
  mods: "모드 목록",
  mod: "모드 상세",
  developers: "개발자 목록",
  developer: "개발자 페이지",
  other: "기타",
}

// Each row's share of the total, as a labeled bar (one color: the label carries the identity)
function Share({ rows, names }: { rows: { key: string; count: number }[]; names?: Record<string, string> }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  if (total === 0) return <p className="text-sm text-muted-foreground">아직 없음</p>
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((row) => {
        const percent = (row.count / total) * 100
        return (
          <li key={row.key}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate">{names?.[row.key] ?? row.key}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {number(row.count)} · {percent.toFixed(percent < 10 ? 1 : 0)}%
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary/80" style={{ width: `${Math.max(percent, 1)}%` }} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

// Visitors per day: one series; the busiest day is labeled, every day on hover
function DailyVisitors({ daily }: { daily: { date: string; visitors: number; pageViews: number }[] }) {
  const max = Math.max(1, ...daily.map((d) => d.visitors))
  const peak = daily.findIndex((d) => d.visitors === max)
  const every = daily.length > 31 ? 14 : daily.length > 8 ? 7 : 1
  return (
    <div>
      <div className="flex h-36 items-end gap-px border-b border-border/60" role="img" aria-label="일별 방문자 수">
        {daily.map((d, i) => (
          <div
            key={d.date}
            className="group relative flex h-full flex-1 flex-col justify-end"
            title={`${d.date}: 방문자 ${d.visitors}명 · 페이지뷰 ${d.pageViews}회`}
          >
            <span
              className={`mb-1 text-center text-[10px] tabular-nums text-muted-foreground ${i === peak && d.visitors > 0 ? "" : "opacity-0 group-hover:opacity-100"}`}
            >
              {d.visitors}
            </span>
            <div
              className="mx-auto w-full max-w-6 rounded-t bg-primary/80 group-hover:bg-primary"
              style={{ height: `${(d.visitors / max) * 100}%`, minHeight: d.visitors ? 2 : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-px">
        {daily.map((d, i) => (
          <span key={d.date} className="flex-1 overflow-visible text-center text-[10px] whitespace-nowrap text-muted-foreground tabular-nums">
            {(daily.length - 1 - i) % every === 0 ? d.date.slice(5).replace("-", ".") : ""}
          </span>
        ))}
      </div>
    </div>
  )
}

// Page views by hour of day: one series; the busiest hour is labeled, every hour on hover
function HourChart({ byHour }: { byHour: number[] }) {
  const max = Math.max(1, ...byHour)
  const peak = byHour.indexOf(max)
  return (
    <div>
      <div className="flex h-28 items-end gap-px border-b border-border/60" role="img" aria-label="시간대별 페이지뷰">
        {byHour.map((count, hour) => (
          <div key={hour} className="group relative flex h-full flex-1 flex-col justify-end" title={`${hour}시: ${count}회`}>
            <span
              className={`mb-1 text-center text-[10px] tabular-nums text-muted-foreground ${hour === peak && count > 0 ? "" : "opacity-0 group-hover:opacity-100"}`}
            >
              {count}
            </span>
            <div
              className="mx-auto w-full max-w-5 rounded-t bg-primary/80 group-hover:bg-primary"
              style={{ height: `${(count / max) * 100}%`, minHeight: count ? 2 : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-px">
        {byHour.map((_, hour) => (
          <span key={hour} className="flex-1 text-center text-[10px] text-muted-foreground tabular-nums">
            {hour % 3 === 0 ? hour : ""}
          </span>
        ))}
      </div>
    </div>
  )
}

type Referrer = Extract<SiteStats, { totals: unknown }>["referrers"][number]

// Each site visits came from; opening one shows which of our pages it sent people to and, when the
// browser said, the exact page on that site
function Referrers({ rows }: { rows: Referrer[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">아직 없음</p>
  return (
    <ol className="space-y-1 text-sm">
      {rows.map((row, i) => (
        <li key={row.key}>
          <details className="group">
            <summary className="flex cursor-pointer list-none items-baseline gap-2 rounded px-1 py-0.5 hover:bg-muted">
              <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{row.key === "(direct)" ? "직접 방문 · 북마크" : row.key}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{number(row.count)}회</span>
              <span aria-hidden className="text-xs text-muted-foreground transition-transform group-open:rotate-90">›</span>
            </summary>
            <div className="mt-1 mb-2 ml-7 space-y-2 border-l border-border/60 pl-3 text-xs">
              <div>
                <p className="mb-1 text-muted-foreground">도착한 페이지</p>
                <ul className="space-y-0.5">
                  {row.landings.map((landing) => (
                    <li key={landing.key} className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate">
                        {"href" in landing && landing.href ? (
                          <ModLink href={landing.href}>{landing.name}</ModLink>
                        ) : "name" in landing ? (
                          landing.name
                        ) : (
                          (PAGE_NAMES[landing.page] ?? landing.page)
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{number(landing.count)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {row.key !== "(direct)" && (
                <div>
                  <p className="mb-1 text-muted-foreground">보낸 페이지 주소</p>
                  {row.paths.length > 0 ? (
                    <ul className="space-y-0.5">
                      {row.paths.map((path) => (
                        <li key={path.path} className="flex items-baseline gap-2">
                          <a
                            href={path.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-w-0 flex-1 truncate font-mono hover:underline"
                          >
                            {path.path}
                          </a>
                          <span className="shrink-0 tabular-nums text-muted-foreground">{number(path.count)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">이 사이트는 도메인만 알려줘요</p>
                  )}
                </div>
              )}
            </div>
          </details>
        </li>
      ))}
    </ol>
  )
}

function SiteStatsSection({ site, days }: { site: SiteStats; days: number }) {
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">사이트 집계</h2>
      <nav className="flex gap-1 text-sm" aria-label="기간">
        {RANGES.map((range) => (
          <Link
            key={range}
            href={`/admin?range=${range}`}
            aria-current={range === days ? "page" : undefined}
            className={`rounded-md px-2.5 py-1 ${range === days ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
          >
            {range === 1 ? "오늘" : `${range}일`}
          </Link>
        ))}
      </nav>
    </div>
  )
  if (!site.enabled) {
    return (
      <div className="space-y-3">
        {header}
        <p className="rounded-xl border p-4 text-sm text-muted-foreground">
          집계 저장소가 연결되지 않았어요. Vercel 대시보드에서 Upstash for Redis를 만들어 이 프로젝트에 연결하고 다시
          배포하면 그때부터 집계가 시작돼요.
        </p>
      </div>
    )
  }
  if ("error" in site) {
    return (
      <div className="space-y-3">
        {header}
        <p className="rounded-xl border border-destructive/40 p-4 text-sm break-all text-destructive">
          집계를 불러오지 못했어요: {site.error}
        </p>
      </div>
    )
  }
  const { totals } = site
  return (
    <div className="space-y-4">
      {header}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="방문자" value={number(totals.visitors)} note={`방문 ${number(totals.visits)}회`} />
        <Tile
          label="페이지뷰"
          value={number(totals.pageViews)}
          note={totals.visits ? `방문당 ${(totals.pageViews / totals.visits).toFixed(1)}쪽` : undefined}
        />
        <Tile label="다운로드 클릭" value={number(totals.downloads)} note={`외부 링크 ${number(site.externalClicks)}회`} />
        <Tile label="번역 요청" value={number(totals.translations)} note={`새로 번역 ${number(totals.freshTranslations)}회`} />
        <Tile
          label="별표 추가 / 해제"
          value={`${number(totals.favoritesAdded)} / ${number(totals.favoritesRemoved)}`}
        />
        <Tile label="검색" value={number(totals.searches)} note={`결과 없음 ${number(totals.emptySearches)}회`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {days > 1 && (
          <Section title="일별 방문자">
            <DailyVisitors daily={site.daily} />
          </Section>
        )}
        <Section title="시간대별 페이지뷰" className={days > 1 ? "" : "lg:col-span-2"}>
          <HourChart byHour={site.byHour} />
        </Section>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Section title="기기">
          <Share rows={site.devices} names={DEVICE_NAMES} />
        </Section>
        <Section title="운영체제">
          <Share rows={site.os} />
        </Section>
        <Section title="브라우저">
          <Share rows={site.browsers} />
        </Section>
        <Section title="국가">
          <Share rows={site.countries.map((row) => ({ ...row, key: countryName(row.key) }))} />
        </Section>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Section title="유입 경로 (눌러서 자세히)">
          <Referrers rows={site.referrers} />
        </Section>
        <Section title="첫 페이지">
          <Share rows={site.entries} names={PAGE_NAMES} />
        </Section>
        <Section title="버튼 클릭">
          <Ranked rows={site.clicks.map((row) => ({ key: row.key, label: CLICK_NAMES[row.key] ?? row.key, value: `${number(row.count)}회` }))} />
        </Section>
        <Section title="외부 링크 (사이트별)">
          <Ranked rows={site.hosts.slice(0, 15).map((row) => ({ key: row.key, label: row.key, value: `${number(row.count)}회` }))} />
        </Section>
        <Section title="외부 링크 (누른 위치)">
          <Share rows={site.areas} names={AREA_NAMES} />
        </Section>
        <Section title="결과 없는 검색어">
          <Ranked rows={site.emptySearches.map((row) => ({ key: row.key, label: row.key, value: `${number(row.count)}회` }))} />
        </Section>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Section title="방문자 사용 언어">
          <Share rows={site.visitorLangs} names={LANG_NAMES} />
        </Section>
        <Section title="번역 언어">
          <Share rows={site.translationLangs} names={LANG_NAMES} />
        </Section>
        <Section title="직접 고른 언어">
          <Share rows={site.chosenLangs} names={LANG_NAMES} />
        </Section>
        <Section title="페이지별 조회">
          <Share rows={site.pages} names={PAGE_NAMES} />
        </Section>
      </div>

      <Section title="모드 관심도 (조회 + 다운로드 순)">
        {site.interest.length === 0 ? (
          <p className="text-sm text-muted-foreground">아직 없음</p>
        ) : (
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1 pr-2 font-normal">모드</th>
                  <th className="px-2 py-1 text-right font-normal">조회</th>
                  <th className="px-2 py-1 text-right font-normal">다운로드</th>
                  <th className="px-2 py-1 text-right font-normal">소스</th>
                  <th className="px-2 py-1 text-right font-normal">번역</th>
                  <th className="px-2 py-1 text-right font-normal">외부 링크</th>
                  <th className="py-1 pl-2 text-right font-normal">별표 증감</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {site.interest.map((row) => (
                  <tr key={row.key} className="border-t border-border/60">
                    <td className="max-w-56 truncate py-1.5 pr-2">
                      {row.href ? <ModLink href={row.href}>{row.name}</ModLink> : row.name}
                    </td>
                    <td className="px-2 py-1.5 text-right">{number(row.views)}</td>
                    <td className="px-2 py-1.5 text-right">{number(row.downloads)}</td>
                    <td className="px-2 py-1.5 text-right text-muted-foreground">{number(row.sources)}</td>
                    <td className="px-2 py-1.5 text-right text-muted-foreground">{number(row.translations)}</td>
                    <td className="px-2 py-1.5 text-right text-muted-foreground">{number(row.external)}</td>
                    <td className="py-1.5 pl-2 text-right text-muted-foreground">
                      {row.favorites > 0 ? `+${row.favorites}` : number(row.favorites)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="별표 많은 모드 (집계 시작 후 전체)">
          <Ranked
            rows={site.favorites.map((row) => ({
              key: row.key,
              label: row.href ? <ModLink href={row.href}>{row.name}</ModLink> : row.name,
              value: `${number(row.count)}개`,
            }))}
          />
        </Section>
        <Section title="인기 검색어">
          <Ranked rows={site.searches.map((row) => ({ key: row.q, label: row.q, value: `${number(row.count)}회` }))} />
        </Section>
      </div>
    </div>
  )
}
