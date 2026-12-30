"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Download, Lock, Unlock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  fetchLockedDealerDueStatement,
  formatStatementAmount,
  formatStatementDate,
  unlockDealerDueStatement,
  type DealerDueStatementMeta,
} from "@/lib/dealer-due-statement"
import { downloadDealerDueStatementPdf } from "@/lib/dealer-due-statement-pdf"
import { IS_BUNDLED_APP } from "@/lib/dealer-statement-path"

export function DealerDueStatementView({
  token,
  dealerId,
  date,
}: {
  token: string
  dealerId?: string
  date?: string
}) {
  const [meta, setMeta] = useState<DealerDueStatementMeta | null>(null)
  const [unlocked, setUnlocked] = useState<DealerDueStatementMeta | null>(null)
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [unlocking, setUnlocking] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError("")
    fetchLockedDealerDueStatement({ token, dealerId, date })
      .then((data) => {
        if (cancelled) return
        setMeta(data)
        if (!data.locked && data.snapshot) setUnlocked(data)
        if (!IS_BUNDLED_APP && (!dealerId || !date)) {
          router.replace(
            `/dealer-statement/${encodeURIComponent(data.dealerId)}/${encodeURIComponent(data.statementDate)}/${encodeURIComponent(token)}`,
          )
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Statement link is invalid")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, dealerId, date, router])

  const unlock = async () => {
    setUnlocking(true)
    setError("")
    try {
      const data = await unlockDealerDueStatement({ token, dealerId, date, password })
      setUnlocked(data)
    } catch (unlockError) {
      setError(unlockError instanceof Error ? unlockError.message : "Could not unlock statement")
    } finally {
      setUnlocking(false)
    }
  }

  const downloadPdf = async () => {
    if (!unlocked) return
    setDownloading(true)
    setError("")
    try {
      await downloadDealerDueStatementPdf(unlocked, password)
    } catch (pdfError) {
      setError(pdfError instanceof Error ? pdfError.message : "Could not download PDF")
    } finally {
      setDownloading(false)
    }
  }

  const snapshot = unlocked?.snapshot

  return (
    <main className="min-h-screen bg-gradient-to-b from-amber-50 via-white to-orange-50 px-4 py-8">
      <div className="mx-auto w-full max-w-4xl">
        <Card className="border-amber-200 shadow-sm">
          <CardHeader className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg text-amber-950">
              {snapshot ? <Unlock className="size-4" /> : <Lock className="size-4" />}
              Daily due statement
            </CardTitle>
            <p className="text-sm text-amber-900/70">
              {dealerId === "admin" || meta?.dealerId === "admin"
                ? "All dealers with installation done and payment still remaining."
                : "Customers whose installation is done and payment is still remaining, split into cash and loan."}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? <p className="text-sm text-muted-foreground">Loading statement link…</p> : null}
            {!loading && error && !meta ? <p className="text-sm font-medium text-red-700">{error}</p> : null}
            {meta ? (
              <div className="rounded-lg border border-amber-100 bg-amber-50/60 p-3 text-sm text-amber-950">
                <p className="font-semibold">{meta.dealerName}</p>
                <p>Dealer ID: {meta.dealerId}</p>
                <p>Date: {formatStatementDate(meta.statementDate)}</p>
                <p className="break-all text-xs text-amber-900/80">{meta.url}</p>
              </div>
            ) : null}

            {meta && !snapshot ? (
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  void unlock()
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="statement-password">
                    {meta.dealerId === "admin" ? "Admin password" : "Portal password"}
                  </Label>
                  <Input
                    id="statement-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={meta.dealerId === "admin" ? "Enter the admin login password" : "Enter the dealer login password"}
                  />
                </div>
                {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}
                <Button type="submit" disabled={unlocking || !password.trim()} className="bg-amber-700 hover:bg-amber-800">
                  {unlocking ? "Unlocking…" : "Unlock statement"}
                </Button>
              </form>
            ) : null}

            {snapshot ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Stat label="Total due" value={snapshot.remainingAmount} />
                  <Stat label="Cash due" value={snapshot.cashDue} />
                  <Stat label="Loan due" value={snapshot.loanDue} />
                  <Stat label="Customers" value={snapshot.customerCount} money={false} />
                </div>
                {snapshot.kind === "admin" || (snapshot.dealers && snapshot.dealers.length > 0) ? (
                  <AdminDealerBreakdown dealers={snapshot.dealers || []} />
                ) : (
                  <>
                    <CustomerDueTable title="Cash" rows={snapshot.customers.filter((row) => row.cashDue > 0)} amountKey="cashDue" />
                    <CustomerDueTable title="Loan" rows={snapshot.customers.filter((row) => row.loanDue > 0)} amountKey="loanDue" />
                  </>
                )}
                {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}
                <Button type="button" variant="outline" disabled={downloading} onClick={() => void downloadPdf()}>
                  <Download className="mr-2 size-4" />
                  {downloading ? "Preparing PDF…" : password ? "Download locked PDF" : "Download PDF"}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </main>
  )
}

function Stat({ label, value, money = true }: { label: string; value: number; money?: boolean }) {
  return (
    <div className="rounded-lg border bg-white px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="text-sm font-bold tabular-nums">{money ? formatStatementAmount(value) : value}</p>
    </div>
  )
}

function CustomerDueTable({
  title,
  rows,
  amountKey,
}: {
  title: string
  rows: Array<{ quotationId: string; customerName: string; customerMobile: string; cashDue: number; loanDue: number }>
  amountKey: "cashDue" | "loanDue"
}) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <p className="bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950">{title}</p>
      <table className="min-w-full text-left text-sm">
        <thead className="text-xs uppercase text-amber-900">
          <tr>
            <th className="px-3 py-2">Customer</th>
            <th className="px-3 py-2">Mobile</th>
            <th className="px-3 py-2">{title} due</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="px-3 py-3 text-muted-foreground" colSpan={3}>
                No {title.toLowerCase()} due for this date.
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={`${title}-${row.quotationId}`} className="border-t">
                <td className="px-3 py-2">{row.customerName}</td>
                <td className="px-3 py-2">{row.customerMobile}</td>
                <td className="px-3 py-2 font-semibold">{formatStatementAmount(row[amountKey])}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}

function AdminDealerBreakdown({
  dealers,
}: {
  dealers: NonNullable<DealerDueStatementMeta["snapshot"]>["dealers"]
}) {
  const rows = dealers || []
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No dealer has remaining amount for this date.</p>
  }
  return (
    <div className="space-y-3">
      {rows.map((dealer) => (
        <div key={dealer.dealerId} className="rounded-lg border">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 px-3 py-2 text-sm">
            <p className="font-semibold text-amber-950">{dealer.dealerName}</p>
            <p className="tabular-nums text-amber-950">
              Remaining {formatStatementAmount(dealer.remainingAmount)} · Cash {formatStatementAmount(dealer.cashDue)} · Loan{" "}
              {formatStatementAmount(dealer.loanDue)}
            </p>
          </div>
          <div className="space-y-2 p-2">
            <CustomerDueTable title="Cash" rows={dealer.customers.filter((row) => row.cashDue > 0)} amountKey="cashDue" />
            <CustomerDueTable title="Loan" rows={dealer.customers.filter((row) => row.loanDue > 0)} amountKey="loanDue" />
          </div>
        </div>
      ))}
    </div>
  )
}
