import type { Metadata } from "next"
import { notFound, permanentRedirect } from "next/navigation"
import DeveloperProfile from "@/components/developer-profile"
import { getDeveloperInfo, getDevelopers, isModOfDeveloper, resolveDeveloper, type Mod } from "@/lib/mods"
import { fetchAllMods } from "@/lib/mods-server"
import { fetchModlistTeam, fetchModlistTeams, type TeamLink, type TeamMemberLink } from "@/lib/modlist"

type Props = { params: Promise<{ id: string }> }

// Pages are generated on first visit and cached, regenerated at most hourly (see app/mods/[id]/page.tsx)
export const revalidate = 3600
export function generateStaticParams() {
  return []
}

const decodeId = (id: string) => {
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}

// The URL key is a handle (current or old) or a user ID
async function findDeveloper(key: string) {
  const { mods, complete } = await fetchAllMods()
  const developer = resolveDeveloper(mods, key)
  // They may be on the source that's down: an error isn't cached, a 404 would be
  if (!developer && !complete) throw new Error("Not every mod source could be loaded")
  const id = developer?.id ?? key
  // Newest first: the newest mod has the current handle
  const devMods = mods
    .filter((mod) => isModOfDeveloper(mod, id))
    .sort((a, b) => (b.uploadedTimestamp || 0) - (a.uploadedTimestamp || 0))
  return { mods, developer, id, devMods }
}

// A team's members, linked to their pages here; or, for a person, the teams they belong to
async function teamLinks(mods: Mod[], id: string): Promise<{ members?: TeamMemberLink[]; teams?: TeamLink[] }> {
  const developers = getDevelopers(mods)
  const hrefOf = new Map(developers.map((dev) => [dev.id, dev.href]))
  try {
    if (id.startsWith("team:")) {
      const team = await fetchModlistTeam(id.slice("team:".length))
      if (!team) return {}
      const members = team.members.map((m) => ({
        name: m.displayName || m.name,
        avatar: m.avatar,
        owner: m.role === "owner",
        href: (m.discordId && hrefOf.get(m.discordId)) || hrefOf.get(`modlist:${m.id}`),
        external: m.discordId ? `https://discord.com/users/${m.discordId}` : undefined,
      }))
      // Owners first, then people with pages here
      members.sort((a, b) => Number(b.owner) - Number(a.owner) || Number(!!b.href) - Number(!!a.href))
      return { members }
    }
    // Only teams that have mods here have pages to link to
    const teamDevs = developers.filter((dev) => dev.isTeam && dev.id.startsWith("team:"))
    if (teamDevs.length === 0) return {}
    const teams = await fetchModlistTeams(teamDevs.map((dev) => dev.id.slice("team:".length)))
    const modlistId = id.startsWith("modlist:") ? id.slice("modlist:".length) : undefined
    return {
      teams: teams
        .filter((team) => team.members.some((m) => m.discordId === id || (modlistId && m.id === modlistId)))
        .map((team) => ({ name: team.name, logo: team.logo, href: hrefOf.get(`team:${team.slug}`)! })),
    }
  } catch (error) {
    console.error("modlist.org team links error:", error)
    return {}
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { developer, devMods } = await findDeveloper(decodeId((await params).id))
  const info = getDeveloperInfo(devMods, developer?.id ?? "")
  const name = info.displayName || info.name
  const isTeam = info.isTeam
  if (developer && name) {
    return {
      title: name,
      description: isTeam
        ? `${name} 팀이 만든 얼불춤(A Dance of Fire and Ice) 모드 목록`
        : `${name}님이 만든 얼불춤(A Dance of Fire and Ice) 모드 목록`,
      alternates: { canonical: developer.path },
    }
  }
  return { title: "개발자" }
}

export default async function DeveloperPage({ params }: Props) {
  const key = decodeId((await params).id)
  const { mods, developer, id, devMods } = await findDeveloper(key)
  if (!developer) notFound()
  // User IDs and old handles go to the current handle's address
  if (developer.path !== `/developers/${encodeURIComponent(key)}`) permanentRedirect(developer.path)
  // Only this developer's mods are sent with the page
  const { members, teams } = await teamLinks(mods, id)
  return <DeveloperProfile developerId={id} initialMods={devMods} members={members} teams={teams} />
}
