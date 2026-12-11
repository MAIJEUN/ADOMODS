"use client"

import { useMemo } from "react"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Calendar, Crown, ExternalLink, Loader2, Package, Users } from "lucide-react"
import { formatDate, getDeveloperInfo, getModId, isListedMod, isModOfDeveloper, type Mod } from "@/lib/mods"
import Link from "next/link"
import { modlistTeamUrl, type TeamLink, type TeamMemberLink } from "@/lib/modlist"
import { useT } from "@/lib/use-lang"
import { BackButton } from "@/components/back-button"
import { ModCard, useMods } from "@/components/mod-card"
import { useModDialog } from "@/components/mod-detail"
import { DeveloperAvatar } from "@/components/developer"

// A small round (person) or rounded-square (team) picture, or the name's first letter
function MiniAvatar({ src, name, square }: { src?: string; name: string; square?: boolean }) {
  const shape = square ? "rounded-md" : "rounded-full"
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" className={`h-9 w-9 shrink-0 bg-muted object-cover ${shape}`} />
  ) : (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center bg-muted text-sm font-semibold ${shape}`}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

const chipClass =
  "flex min-w-0 items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm transition-colors hover:border-primary/50 hover:bg-accent"

function MemberChip({ member }: { member: TeamMemberLink }) {
  const { t } = useT()
  const body = (
    <>
      <MiniAvatar src={member.avatar} name={member.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{member.name}</span>
        {member.owner && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Crown className="h-3 w-3" />
            {t("dev.owner")}
          </span>
        )}
      </span>
      {!member.href && member.external && <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />}
    </>
  )
  if (member.href)
    return (
      <Link href={member.href} className={chipClass}>
        {body}
      </Link>
    )
  if (member.external)
    return (
      <a href={member.external} target="_blank" rel="noopener noreferrer" className={chipClass}>
        {body}
      </a>
    )
  return <div className={chipClass.replace(/hover:\S+/g, "")}>{body}</div>
}

export default function DeveloperProfile({
  developerId,
  initialMods,
  members,
  teams,
}: {
  developerId: string
  initialMods?: Mod[]
  members?: TeamMemberLink[]
  teams?: TeamLink[]
}) {
  const { t, locale } = useT()
  const { mods, error, isLoading } = useMods(initialMods)
  const { openMod, dialog } = useModDialog(mods)

  const developerMods = useMemo(
    () =>
      mods
        .filter((mod: Mod) => isListedMod(mod) && isModOfDeveloper(mod, developerId))
        .sort((a, b) => (b.uploadedTimestamp || 0) - (a.uploadedTimestamp || 0)),
    [mods, developerId],
  )

  // Their name and avatar on their newest mod (they may be one of several developers there)
  const latest = developerMods[0]
  const info = useMemo(() => getDeveloperInfo(developerMods, developerId), [developerMods, developerId])
  const name = info.displayName || info.name || developerId
  // The handle under a nickname, since that's what people know them by on Discord
  const handle = !info.isTeam && info.displayName && info.name && info.displayName.toLowerCase() !== info.name.toLowerCase() ? info.name : null
  const avatarMod = info.avatar
  const firstUpload = developerMods[developerMods.length - 1]?.uploadedTimestamp
  const discordProfileUrl = /^\d+$/.test(developerId) ? `https://discord.com/users/${developerId}` : null
  // Teams are modlist.org organizations
  const team = info.isTeam ? developerMods.find((mod) => mod.modlist?.team)?.modlist?.team : undefined

  return (
    <div className="space-y-8">
      <BackButton fallbackHref="/developers" fallbackLabel="common.developerList" />

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      )}

      {error && (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="text-destructive">{t("common.error")}</CardTitle>
            <CardDescription>
              {t("common.loadError")}
              <br />
              <span className="text-xs font-mono mt-2 block">{error.message}</span>
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {!isLoading && !error && developerMods.length === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t("dev.notFound")}</CardTitle>
            <CardDescription>{t("dev.notFoundHint")}</CardDescription>
          </CardHeader>
        </Card>
      )}

      {!isLoading && !error && developerMods.length > 0 && (
        <>
          <section className="flex flex-col gap-6 sm:flex-row sm:items-center">
            {avatarMod && <DeveloperAvatar mod={avatarMod} size="lg" />}
            <div className="min-w-0 flex-1 space-y-2">
              <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-3xl font-bold break-words">
                {name}
                {team && (
                  <Badge variant="outline" className="rounded-full px-2.5 text-xs font-medium">
                    {t("dev.team")}
                  </Badge>
                )}
              </h1>
              {handle && <p className="-mt-1 text-sm text-muted-foreground">@{handle}</p>}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Package className="h-4 w-4" />
                  {t("dev.modCount", { n: developerMods.length })}
                </span>
                {firstUpload && latest?.uploadedTimestamp && (
                  <span className="flex items-center gap-1.5">
                    <Calendar className="h-4 w-4" />
                    {firstUpload === latest.uploadedTimestamp
                      ? formatDate(firstUpload, locale)
                      : `${formatDate(firstUpload, locale)} ~ ${formatDate(latest.uploadedTimestamp, locale)}`}
                  </span>
                )}
              </div>
            </div>
            {team && (
              <Button variant="outline" asChild>
                <a href={modlistTeamUrl(team.slug)} target="_blank" rel="noopener noreferrer">
                  {t("dev.modlistTeam")}
                  <ExternalLink className="ml-2 h-3 w-3" />
                </a>
              </Button>
            )}
            {discordProfileUrl && (
              <Button variant="outline" asChild>
                <a href={discordProfileUrl} target="_blank" rel="noopener noreferrer">
                  {t("dev.discordProfile")}
                  <ExternalLink className="ml-2 h-3 w-3" />
                </a>
              </Button>
            )}
          </section>

          {members && members.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <h3 className="text-xl font-semibold">{t("dev.members")}</h3>
                <Badge variant="secondary">{members.length}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {members.map((member, index) => (
                  <MemberChip key={`${member.name}-${index}`} member={member} />
                ))}
              </div>
            </section>
          )}

          {teams && teams.length > 0 && (
            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-xl font-semibold">
                <Users className="h-5 w-5" />
                {t("dev.teams")}
              </h3>
              <div className="flex flex-wrap gap-2">
                {teams.map((team) => (
                  <Link key={team.href} href={team.href} className={chipClass}>
                    <MiniAvatar src={team.logo} name={team.name} square />
                    <span className="truncate font-medium">{team.name}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <h3 className="text-xl font-semibold">{t("dev.mods")}</h3>
              <Badge variant="secondary">{developerMods.length}</Badge>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {developerMods.map((mod, index) => (
                <ModCard key={getModId(mod) || index} mod={mod} onOpen={openMod} showDeveloper={false} />
              ))}
            </div>
          </section>
        </>
      )}

      {dialog}
    </div>
  )
}
