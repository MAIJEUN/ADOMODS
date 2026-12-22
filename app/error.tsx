"use client"

import { LoadError } from "@/components/load-error"

export default function PageError() {
  // A full reload rather than reset(): what failed is usually the data the server renders with
  return <LoadError page onRetry={() => window.location.reload()} />
}
