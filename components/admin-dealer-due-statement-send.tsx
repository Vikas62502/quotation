"use client"

import { useCallback, useEffect, useState } from "react"
import { Send } from "lucide-react"
import { api, apiErrorToUserMessage } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { formatStatementAmount, formatStatementDate } from "@/lib/dealer-due-statement"
import { useToast } from "@/hooks/use-toast"

type EligibleDealer = {
  dealerId: string
  dealerName: string
  customerCount: number
  remainingAmount: number
  cashDue: number
  loanDue: number
  inactive?: boolean
  whatsappTo?: string
  representativeMissing?: boolean
}

type PreviewData = {
  statementDate: string
  eligibleCount: number
  dealers: EligibleDealer[]
}

type DispatchData = {
  results?: Array<{ whatsapp?: string }>
  skippedZero?: number
}

function readApiData<T>(response: unknown): T {
  if (response && typeof response === "object" && "data" in response) {
    const nested = (response as { data?: T }).data
    if (nested && typeof nested === "object") return nested
  }
  return (response || {}) as T
}

type PendingSend = { kind: "all" } | { kind: "one"; dealer: EligibleDealer }

export function AdminDealerDueStatementSend({ enabled }: { enabled: boolean }) {
  const { toast } = useToast()
  const [preview, setPreview] = useState<PreviewData | null>(null)
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [pendingSend, setPendingSend] = useState<PendingSend | null>(null)
  const [error, setError] = useState("")

  const loadPreview = useCallback(async () => {
    if (!enabled) return
    setLoading(true)
    setError("")
    try {
      const data = readApiData<PreviewData>(await api.admin.dealerDueStatements.preview())
      const dealers = Array.isArray(data.dealers) ? data.dealers : []
      setPreview({
        statementDate: String(data.statementDate || ""),
        eligibleCount: Number(data.eligibleCount || dealers.length || 0),
        dealers: dealers.map((dealer) => ({
          ...dealer,
          cashDue: Number(dealer.cashDue || 0),
          loanDue: Number(dealer.loanDue || 0),
          inactive: dealer.inactive === true,
          whatsappTo: dealer.whatsappTo || dealer.dealerName,
          representativeMissing: dealer.representativeMissing === true,
        })),
      })
    } catch (loadError) {
      setPreview(null)
      setError(apiErrorToUserMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [enabled])

  useEffect(() => {
    void loadPreview()
  }, [loadPreview])

  const sendStatements = async (dealerId?: string) => {
    setSending(true)
    setError("")
    try {
      const data = readApiData<DispatchData>(await api.admin.dealerDueStatements.sendAll(dealerId))
      const results = data.results || []
      const sent = results.filter((row) => row.whatsapp === "sent").length
      const skipped = results.filter((row) => row.whatsapp === "skipped").length
      const failed = results.filter((row) => row.whatsapp === "failed").length
      toast({
        title: "Dealer due statements",
        description: `Sent ${sent}. Already sent ${skipped}. Failed ${failed}. Dealers with ₹0 remaining were left out.`,
      })
      await loadPreview()
    } catch (sendError) {
      setError(apiErrorToUserMessage(sendError))
      toast({
        title: "Could not send dealer statements",
        description: apiErrorToUserMessage(sendError),
        variant: "destructive",
      })
    } finally {
      setSending(false)
      setPendingSend(null)
    }
  }

  if (!enabled) return null

  const dealers = preview?.dealers || []
  const pendingDealer = pendingSend?.kind === "one" ? pendingSend.dealer : null

  return (
    <>
      <Card className="border-amber-200 bg-gradient-to-r from-amber-50 to-white shadow-sm">
        <CardHeader className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base text-amber-950">Dealer due statement</CardTitle>
            <p className="mt-1 text-sm text-amber-900/75">
              {loading && !preview
                ? "Checking dealer remaining amounts…"
                : preview
                  ? `${formatStatementDate(preview.statementDate)} · ${preview.eligibleCount} dealer${preview.eligibleCount === 1 ? "" : "s"} · WhatsApp goes automatically at 10:00 AM`
                  : "Installation-done remaining, cash, and loan for each dealer"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={loading || sending} onClick={() => void loadPreview()}>
              Refresh list
            </Button>
            <Button
              type="button"
              className="bg-amber-700 hover:bg-amber-800"
              disabled={sending || loading || dealers.length === 0}
              onClick={() => setPendingSend({ kind: "all" })}
            >
              <Send className="mr-2 size-4" />
              {sending ? "Sending…" : "Send to all dealers"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          {error ? <p className="mb-2 text-sm font-medium text-rose-700">{error}</p> : null}
          {dealers.length > 0 ? (
            <div className="max-h-64 space-y-1 overflow-y-auto text-sm text-amber-950">
              {dealers.map((dealer) => (
                <div key={dealer.dealerId} className="flex items-center justify-between gap-3 rounded-md bg-white/80 px-2 py-1.5">
                  <span className="min-w-0 truncate">
                    {dealer.dealerName}
                    {dealer.inactive ? (
                      <span className="block text-xs text-amber-900/70">
                        {dealer.representativeMissing
                          ? "Inactive · assign a senior representative"
                          : `Inactive · WhatsApp to ${dealer.whatsappTo}`}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-right tabular-nums">
                      <span className="block">{dealer.customerCount} · {formatStatementAmount(dealer.remainingAmount)}</span>
                      <span className="block text-xs text-amber-900/70">
                        Cash {formatStatementAmount(dealer.cashDue)} · Loan {formatStatementAmount(dealer.loanDue)}
                      </span>
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      disabled={sending}
                      onClick={() => setPendingSend({ kind: "one", dealer })}
                    >
                      Send
                    </Button>
                  </span>
                </div>
              ))}
            </div>
          ) : !loading ? (
            <p className="text-sm text-amber-900/75">No dealer has installation-done remaining above ₹0.</p>
          ) : null}
        </CardContent>
      </Card>

      <AlertDialog open={pendingSend !== null} onOpenChange={(open) => !open && !sending && setPendingSend(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pendingDealer ? `Send due statement to ${pendingDealer.dealerName}?` : "Send due statements?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDealer
                ? pendingDealer.inactive
                  ? pendingDealer.representativeMissing
                    ? `${pendingDealer.dealerName} is inactive and has no senior representative. The due stays ${formatStatementAmount(pendingDealer.remainingAmount)} and WhatsApp will not be sent until a senior representative is assigned.`
                    : `WhatsApp will go to ${pendingDealer.whatsappTo} with ${pendingDealer.dealerName}'s remaining amount ${formatStatementAmount(pendingDealer.remainingAmount)}.`
                  : `WhatsApp will go to ${pendingDealer.dealerName} with the remaining amount ${formatStatementAmount(pendingDealer.remainingAmount)}.`
                : `WhatsApp will go for each dealer whose installation-done remaining amount is above ₹0. An inactive dealer's due stays the same amount and goes to the senior representative. Dealers with ₹0 remaining will not receive it.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={sending}
              onClick={() => void sendStatements(pendingDealer?.dealerId)}
            >
              Send WhatsApp
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
