import { NextResponse } from "next/server"
import { fetchAllMods } from "@/lib/mods-server"

export async function GET() {
  try {
    const { mods, complete } = await fetchAllMods()
    return NextResponse.json(mods, {
      // A list missing one source is only kept until the next try
      headers: { "Cache-Control": complete ? "public, s-maxage=900, stale-while-revalidate=3600" : "public, s-maxage=60" },
    })
  } catch (error) {
    console.error("Mods API fetch error:", error)
    // Error objects serialize to {}, so send the message instead
    const details = error instanceof Error ? error.message : String(error)
    return NextResponse.json({ error: "Failed to fetch mods", details }, { status: 502 })
  }
}
