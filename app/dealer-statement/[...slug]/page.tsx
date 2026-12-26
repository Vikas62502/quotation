"use client"

import { use } from "react"
import { DealerDueStatementView } from "@/components/dealer-due-statement-view"

export default function DealerStatementPage({
  params,
}: {
  params: Promise<{ slug: string[] }>
}) {
  const { slug } = use(params)
  const parts = (slug || []).map((part) => decodeURIComponent(part))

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
