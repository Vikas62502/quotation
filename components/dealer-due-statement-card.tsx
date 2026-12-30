"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Copy, FileText, Link2 } from "lucide-react"
import { api, apiErrorToUserMessage } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatStatementAmount, formatStatementDate, type DealerDueStatementMeta } from "@/lib/dealer-due-statement"
import { downloadDealerDueStatementPdf } from "@/lib/dealer-due-statement-pdf"
import { dealerStatementHref } from "@/lib/dealer-statement-path"

function localStatementPath(statement: DealerDueStatementMeta): string {
  try {
    return dealerStatementHref(new URL(statement.url).pathname)
  } catch {
    return `/dealer-statement/${encodeURIComponent(statement.dealerId)}/${encodeURIComponent(statement.statementDate)}`
  }
}

export function DealerDueStatementCard() {
  const [statement, setStatement] = useState<DealerDueStatementMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const response = (await api.dealers.getDueStatement()) as { data?: DealerDueStatementMeta | null }
      if (response.data) {
        setStatement(response.data)
      } else {
        // No link yet today — create it so the dealer always sees today's open link.
        const prepared = (await api.dealers.prepareDueStatement()) as { data?: DealerDueStatementMeta }
        setStatement(prepared.data || null)
      }
    } catch (loadError) {
      setStatement(null)
      setError(apiErrorToUserMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const prepare = async () => {
    setBusy(true)
    setError("")
    try {
      const response = (await api.dealers.prepareDueStatement()) as { data?: DealerDueStatementMeta }
      setStatement(response.data || null)
    } catch (prepareError) {
      setError(apiErrorToUserMessage(prepareError))
    } finally {
      setBusy(false)
    }
  }

  const copyLink = async () => {
    if (!statement?.url) return
    await navigator.clipboard.writeText(statement.url)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Card className="mb-3 gap-0 border-amber-200 py-0 lg:mb-4">
      <CardHeader className="border-b border-amber-100 bg-amber-50/70 p-3 sm:px-4">
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-amber-700 text-white">
            <FileText className="size-3.5" />
          </div>
          <div>
            <CardTitle className="text-sm text-amber-950 sm:text-base">Today’s due statement</CardTitle>
            <p className="text-[11px] text-amber-900/70">
              Unique daily link, created automatically. It opens directly without a password.
            </p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 p-3 sm:px-4">
        {loading ? <p className="text-xs text-muted-foreground">Loading today’s statement…</p> : null}
        {error ? <p className="text-xs font-medium text-red-700">{error}</p> : null}
        {!loading && !statement ? (
          <Button type="button" size="sm" className="h-8 bg-amber-700 text-xs hover:bg-amber-800" disabled={busy} onClick={() => void prepare()}>
            {busy ? "Preparing…" : "Create today’s link"}
          </Button>
        ) : null}
        {statement ? (
          <div className="space-y-2">
            <p className="text-xs text-amber-950">
              {formatStatementDate(statement.statementDate)} · Remaining{" "}
              {formatStatementAmount(statement.snapshot?.remainingAmount || 0)} · {statement.snapshot?.customerCount || 0} customers
            </p>
            <p className="break-all rounded-md border bg-white px-2 py-1.5 text-[11px] text-slate-700">{statement.url}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => void copyLink()}>
                <Copy className="mr-1 size-3.5" />
                {copied ? "Copied" : "Copy link"}
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" asChild>
                <Link href={localStatementPath(statement)} prefetch={false}>
                  <Link2 className="mr-1 size-3.5" />
                  Open page
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                disabled={!statement.snapshot}
                onClick={() => {
                  if (!statement.snapshot) return
                  void downloadDealerDueStatementPdf(statement, "")
                }}
              >
                Download PDF
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" disabled={busy} onClick={() => void prepare()}>
                Refresh today
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
