import type { Metadata } from "next"
import DevelopersList from "@/components/developers-list"
import { getDevelopers, toDeveloperRef } from "@/lib/mods"
import { getListPageMods } from "@/lib/mods-server"

export const revalidate = 3600

export const metadata: Metadata = {
  title: "개발자",
  description: "얼불춤(A Dance of Fire and Ice) 모드 개발자 목록",
  alternates: { canonical: "/developers" },
}

export default async function DevelopersPage() {
  // Only what the list shows, not every mod's description
  const developers = getDevelopers(await getListPageMods()).map((dev) => ({ ...dev, avatarMod: toDeveloperRef(dev.avatarMod) }))
  return <DevelopersList initialDevelopers={developers} />
}
