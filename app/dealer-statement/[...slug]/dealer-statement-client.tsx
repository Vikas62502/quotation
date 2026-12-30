"use client"

import { Suspense } from "react"
import { useSearchParams } from "next/navigation"
import { DealerDueStatementView } from "@/components/dealer-due-statement-view"
import { BUNDLED_STATEMENT_SLUG } from "@/lib/dealer-statement-path"

function BundledDealerStatement() {
  const raw = useSearchParams().get("s") || ""
  return <DealerStatementParts parts={raw.split("/").filter(Boolean)} />
}

export default function DealerStatementClient({ slug }: { slug: string[] }) {
  if (slug.length === 1 && slug[0] === BUNDLED_STATEMENT_SLUG) {
    return (
      <Suspense fallback={<main className="min-h-screen bg-amber-50" />}>
        <BundledDealerStatement />
      </Suspense>
    )
  }
  return <DealerStatementParts parts={slug.map((part) => decodeURIComponent(part))} />
}

function DealerStatementParts({ parts }: { parts: string[] }) {
  if (parts.length === 1 && parts[0]) {
    return <DealerDueStatementView token={parts[0]} />
  }

  if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
    return <DealerDueStatementView dealerId={parts[0]} date={parts[1]} token={parts[2]} />
  }

  if (parts.length === 2 && parts[0] === "admin" && parts[1]) {
    return <DealerDueStatementView token={parts[1]} dealerId="admin" />
  }

  return (
    <main className="min-h-screen bg-amber-50 px-4 py-10">
      <p className="text-sm font-medium text-red-700">Statement link is invalid</p>
    </main>
  )
}
