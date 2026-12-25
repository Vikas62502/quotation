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
}

type PreviewData = {
  statementDate: string
  eligibleCount: number
  dealers: EligibleDealer[]
}

export function AdminDealerDueStatementSend({ enabled }: { enabled: boolean }) {
  const { toast } = useToast()
  const [preview, setPreview] = useState<PreviewData | null>(null)
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState("")

  const loadPreview = useCallback(async () => {
    if (!enabled) return
    setLoading(true)
    setError("")
    try {
      const response = (await api.admin.dealerDueStatements.preview()) as { data?: PreviewData }
      setPreview(response.data || { statementDate: "", eligibleCount: 0, dealers: [] })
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

  const sendAll = async () => {
    setSending(true)
    setError("")
    try {
      const response = (await api.admin.dealerDueStatements.sendAll()) as {
        data?: { results?: Array<{ whatsapp?: string }>; skippedZero?: number }
      }
      const results = response.data?.results || []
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
      setConfirmOpen(false)
    }
  }

  if (!enabled) return null
  if (loading && !preview) {
    return <p className="text-sm text-muted-foreground">Checking dealer remaining amounts…</p>
  }
  if (error && !preview) {
    return <p className="text-sm font-medium text-rose-700">{error}</p>
  }
  if (!preview || preview.eligibleCount <= 0) return null

  return (
    <>
      <Card className="border-amber-200 bg-gradient-to-r from-amber-50 to-white shadow-sm">
        <CardHeader className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base text-amber-950">Dealer due statement</CardTitle>
            <p className="mt-1 text-sm text-amber-900/75">
              {formatStatementDate(preview.statementDate)} · {preview.eligibleCount} dealer
              {preview.eligibleCount === 1 ? "" : "s"} with installation done and remaining above ₹0
            </p>
          </div>
          <Button
            type="button"
            className="bg-amber-700 hover:bg-amber-800"
            disabled={sending}
            onClick={() => setConfirmOpen(true)}
          >
            <Send className="mr-2 size-4" />
            {sending ? "Sending…" : "Send to all dealers"}
          </Button>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <div className="max-h-40 space-y-1 overflow-y-auto text-sm text-amber-950">
            {preview.dealers.map((dealer) => (
              <div key={dealer.dealerId} className="flex items-center justify-between gap-3 rounded-md bg-white/80 px-2 py-1">
                <span className="truncate">{dealer.dealerName}</span>
                <span className="shrink-0 tabular-nums">
                  {dealer.customerCount} · {formatStatementAmount(dealer.remainingAmount)}
                </span>
              </div>
            ))}
          </div>
          {error ? <p className="mt-2 text-sm font-medium text-rose-700">{error}</p> : null}
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send due statements?</AlertDialogTitle>
            <AlertDialogDescription>
              WhatsApp will go to {preview.eligibleCount} dealer{preview.eligibleCount === 1 ? "" : "s"} whose
              installation-done remaining amount is above ₹0. Dealers with ₹0 remaining will not receive it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={sending} onClick={() => void sendAll()}>
              Send WhatsApp
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
