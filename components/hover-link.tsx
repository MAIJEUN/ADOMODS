"use client"

import { useState, type ComponentProps } from "react"
import Link from "next/link"

// A link whose page is only prefetched once someone points at it (or focuses or touches it). Lists of mods and
// developers have hundreds of links, and prefetching each one on screen makes the server build all those pages.
export function HoverLink(props: ComponentProps<typeof Link>) {
  const [wanted, setWanted] = useState(false)
  const want = () => setWanted(true)
  return <Link {...props} prefetch={wanted ? null : false} onPointerEnter={want} onTouchStart={want} onFocus={want} />
}
