"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, ApiError } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import { recordStepOtpVerification } from "@/lib/step-otp-verifications"

export type VisitActionOtpRequest = {
  visitId: string
  quotationId?: string
  /** e.g. "Complete visit", "Reschedule visit", "Cancel (reject) visit" */
  actionLabel: string
  customerLabel?: string
}

type OtpGate = VisitActionOtpRequest & { id: number }

const OTP_PURPOSE = "visit_action" as const

/**
 * OTP gate for every Visitor panel action (accept, complete, incomplete, reschedule, cancel/reject).
 * The OTP is sent to the visitor's registered mobile (server resolves it from the visit's visitor).
 * `requestOtp()` resolves true only after the 4-digit OTP is verified; false when cancelled.
 */
export function useVisitActionOtp(options: {
  useApi?: boolean
  /** Visitor name / mobile shown in the dialog (display only — the server picks the number). */
  visitorName?: string
  visitorMobile?: string
}): {
  requestOtp: (request: VisitActionOtpRequest) => Promise<boolean>
  otpDialog: ReactNode
  otpOpen: boolean
} {
  const useApi = options.useApi ?? process.env.NEXT_PUBLIC_USE_API !== "false"
  const { toast } = useToast()
  const [gate, setGate] = useState<OtpGate | null>(null)
  const resolverRef = useRef<((ok: boolean) => void) | null>(null)
  const idRef = useRef(0)
  const [code, setCode] = useState("")
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [verifying, setVerifying] = useState(false)

  const finish = useCallback((ok: boolean) => {
    const resolve = resolverRef.current
    resolverRef.current = null
    setGate(null)
    resolve?.(ok)
  }, [])

  const requestOtp = useCallback(
    (request: VisitActionOtpRequest) =>
      new Promise<boolean>((resolve) => {
        resolverRef.current?.(false)
        resolverRef.current = resolve
        idRef.current += 1
        setCode("")
        setSent(false)
        setSending(false)
        setVerifying(false)
        setGate({ ...request, id: idRef.current })
      }),
    [],
  )

  useEffect(
    () => () => {
      resolverRef.current?.(false)
      resolverRef.current = null
    },
    [],
  )

  const storageKey = gate ? `visitActionOtp:${gate.visitId}` : ""
  const who = options.visitorName?.trim() || "the visitor"
  const mobile = options.visitorMobile?.replace(/\D/g, "").slice(-10) || ""

  const handleSend = async () => {
    if (!gate) return
    setSending(true)
    try {
      if (useApi) {
        await api.approvalOtp.send({
          quotationId: gate.quotationId || gate.visitId,
          purpose: OTP_PURPOSE,
          recipient: "visitor",
          visitId: gate.visitId,
          visitAction: gate.actionLabel,
          stepLabel: gate.actionLabel,
        })
      } else {
        const otp = String(Math.floor(1000 + Math.random() * 9000))
        sessionStorage.setItem(storageKey, JSON.stringify({ otp, expiresAt: Date.now() + 30 * 60 * 1000 }))
        toast({ title: "OTP (local mode)", description: `Use ${otp} — SMS is skipped without API.` })
      }
      setSent(true)
      setCode("")
      toast({
        title: "OTP sent",
        description: `Sent to ${who}${mobile ? ` (${mobile})` : ""}. Valid 30 minutes.`,
      })
    } catch (error) {
      toast({
        title: "Could not send OTP",
        description: error instanceof ApiError ? error.message : "SMS failed. Try again.",
        variant: "destructive",
      })
    } finally {
      setSending(false)
    }
  }

  const handleVerify = async () => {
    if (!gate) return
    const otpTrim = code.trim()
    if (!sent) {
      toast({ title: "Send OTP first", description: "Send the OTP, then verify.", variant: "destructive" })
      return
    }
    if (!/^\d{4}$/.test(otpTrim)) {
      toast({
        title: "Enter 4-digit OTP",
        description: "OTP must be the 4-digit code sent by SMS.",
        variant: "destructive",
      })
      return
    }
    setVerifying(true)
    try {
      let verifiedLabel: string | undefined
      if (useApi) {
        const res: any = await api.approvalOtp.verify({
          quotationId: gate.quotationId || gate.visitId,
          otp: otpTrim,
          purpose: OTP_PURPOSE,
          visitId: gate.visitId,
        })
        const d = res?.data ?? res ?? {}
        verifiedLabel = String(d.recipientLabel || d.byLabel || "").trim() || undefined
      } else {
        const raw = sessionStorage.getItem(storageKey)
        const parsed = raw ? (JSON.parse(raw) as { otp?: string; expiresAt?: number }) : null
        if (!parsed?.otp || !parsed.expiresAt || parsed.expiresAt < Date.now()) {
          sessionStorage.removeItem(storageKey)
          throw new ApiError("OTP expired. Please send a new OTP.", "VAL_OTP")
        }
        if (parsed.otp !== otpTrim) throw new ApiError("Incorrect OTP", "VAL_OTP")
        sessionStorage.removeItem(storageKey)
      }
      // Customer timeline: remember who verified this visit action.
      if (gate.quotationId) {
        recordStepOtpVerification({
          quotationId: gate.quotationId,
          purpose: OTP_PURPOSE,
          stepLabel: gate.actionLabel,
          byLabel: verifiedLabel || options.visitorName?.trim() || "Visitor",
          byMobile: mobile || undefined,
          visitId: gate.visitId,
        })
      }
      toast({ title: "OTP verified", description: "Submitting…" })
      finish(true)
    } catch (error) {
      toast({
        title: "OTP verification failed",
        description: error instanceof ApiError ? error.message : "Incorrect or expired OTP.",
        variant: "destructive",
      })
    } finally {
      setVerifying(false)
    }
  }

  const otpDialog = (
    <Dialog open={!!gate} onOpenChange={(open) => (!open ? finish(false) : undefined)}>
      <DialogContent className="z-[140] max-w-md" overlayClassName="z-[140]">
        <DialogHeader>
          <DialogTitle>OTP required</DialogTitle>
          <DialogDescription>
            {gate ? (
              <>
                <span className="font-medium text-foreground">{gate.actionLabel}</span>
                {gate.customerLabel ? ` · ${gate.customerLabel}` : ""}
                <br />
                An OTP will be sent to {who}
                {mobile ? ` (${mobile})` : ""}. Send it, then enter the 4-digit code to continue.
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={sending || verifying} onClick={() => void handleSend()}>
              {sending ? "Sending…" : sent ? "Resend OTP" : "Send OTP"}
            </Button>
            {sent ? <span className="text-[11px] text-muted-foreground">OTP sent — enter code below</span> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="visit-action-otp-code">Enter OTP</Label>
            <Input
              id="visit-action-otp-code"
              inputMode="numeric"
              maxLength={4}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  void handleVerify()
                }
              }}
              placeholder="4-digit OTP"
              className="font-mono tracking-widest"
              autoComplete="one-time-code"
              disabled={!sent || verifying}
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" disabled={verifying} onClick={() => finish(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!sent || verifying || code.length !== 4} onClick={() => void handleVerify()}>
            {verifying ? "Verifying…" : "Verify & continue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  return { requestOtp, otpDialog, otpOpen: !!gate }
}
