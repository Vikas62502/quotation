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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { api, ApiError } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import { recordStepOtpVerification } from "@/lib/step-otp-verifications"
import {
  findAssigneeByName,
  listAssigneesFromDirectory,
  toOtpAssignee,
  type OtpAssignee,
  type OtpAssigneeAccess,
} from "@/lib/metering-assignable-directory"

type MeteringOtpAssignee = OtpAssignee

export type MeteringStepOtpRequest = {
  quotationId: string
  /** e.g. "Move to WCC Pending" / "Submit installation" */
  stepLabel: string
  /** Optional customer line for context. */
  customerLabel?: string
  /** File's current "Assigned person" text — preselects the matching user. */
  assignedPersonName?: string
}

export type AssigneeOtpOptions = {
  useApi?: boolean
  /** Users list when the caller already has it (Admin → Users). */
  assignees?: OtpAssignee[]
  /** Used only when the API / directory returned nobody (e.g. the logged-in installer themself). */
  fallbackAssignees?: OtpAssignee[]
  purpose: "metering_step" | "installation_submit"
  accessKey: OtpAssigneeAccess
  /** "Metering" / "Installation" */
  accessLabel: string
}

type OtpGate = MeteringStepOtpRequest & { id: number }

/**
 * OTP gate that sends a 4-digit OTP to the assigned person: pick any active user who has the section's
 * access checkbox (with a mobile number). `requestOtp()` resolves true only after the OTP is verified;
 * false when cancelled. Used for forward Metering steps and Installation submit.
 * List source: `assignees` option → `/approval-otp/assignees?access=…` → Admin-synced local directory → `fallbackAssignees`.
 */
export function useAssigneeOtp(options: AssigneeOtpOptions): {
  requestOtp: (request: MeteringStepOtpRequest) => Promise<boolean>
  otpDialog: ReactNode
} {
  const OTP_PURPOSE = options.purpose
  const { accessKey, accessLabel } = options
  const useApi = options.useApi ?? process.env.NEXT_PUBLIC_USE_API !== "false"
  const providedAssignees = options.assignees
  const { toast } = useToast()
  const [gate, setGate] = useState<OtpGate | null>(null)
  const resolverRef = useRef<((ok: boolean) => void) | null>(null)
  const idRef = useRef(0)

  const [assigneeId, setAssigneeId] = useState("")
  const [fetchedAssignees, setFetchedAssignees] = useState<MeteringOtpAssignee[] | null>(null)
  const [loadingAssignees, setLoadingAssignees] = useState(false)
  const [code, setCode] = useState("")
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [verifying, setVerifying] = useState(false)

  const firstNonEmpty = (...lists: Array<OtpAssignee[] | null | undefined>): OtpAssignee[] =>
    lists.find((l) => l && l.length > 0) || []
  const assignees: MeteringOtpAssignee[] = firstNonEmpty(
    providedAssignees,
    fetchedAssignees,
    listAssigneesFromDirectory(accessKey),
    options.fallbackAssignees,
  )

  const resetFields = () => {
    setAssigneeId("")
    setCode("")
    setSent(false)
    setSending(false)
    setVerifying(false)
  }
  const resetFieldsRef = useRef(resetFields)
  resetFieldsRef.current = resetFields

  const finish = useCallback((ok: boolean) => {
    const resolve = resolverRef.current
    resolverRef.current = null
    setGate(null)
    resolve?.(ok)
  }, [])

  const requestOtp = useCallback(
    (request: MeteringStepOtpRequest) =>
      new Promise<boolean>((resolve) => {
        // A newer request replaces an unfinished one.
        resolverRef.current?.(false)
        resolverRef.current = resolve
        idRef.current += 1
        resetFieldsRef.current()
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

  // Load users with the section access when the dialog opens (unless the caller supplied them).
  const hasProvided = Boolean(providedAssignees && providedAssignees.length > 0)
  useEffect(() => {
    if (!gate || hasProvided || !useApi) return
    let cancelled = false
    setLoadingAssignees(true)
    api.approvalOtp
      .assignees(accessKey)
      .then((rows) => {
        if (cancelled) return
        const list = rows
          .map((r) => toOtpAssignee(r))
          .filter((r): r is MeteringOtpAssignee => Boolean(r))
        setFetchedAssignees(list)
      })
      .catch(() => {
        if (!cancelled) setFetchedAssignees(null)
      })
      .finally(() => {
        if (!cancelled) setLoadingAssignees(false)
      })
    return () => {
      cancelled = true
    }
  }, [gate?.id, hasProvided, useApi]) // eslint-disable-line react-hooks/exhaustive-deps

  // Preselect the quotation's assigned person when they are in the list.
  useEffect(() => {
    if (!gate || assigneeId) return
    const match = findAssigneeByName(assignees, gate.assignedPersonName)
    if (match) setAssigneeId(match.id)
  }, [gate, assignees, assigneeId])

  const selectedAssignee = assignees.find((a) => a.id === assigneeId)
  const storageKey = gate ? `${OTP_PURPOSE}Otp:${gate.quotationId}` : ""

  const handleSend = async () => {
    if (!gate) return
    if (!selectedAssignee) {
      toast({
        title: "Select assigned person",
        description: "Choose who should receive the OTP.",
        variant: "destructive",
      })
      return
    }
    setSending(true)
    try {
      if (useApi) {
        await api.approvalOtp.send({
          quotationId: gate.quotationId,
          purpose: OTP_PURPOSE,
          recipientUserId: selectedAssignee.id,
          recipientUsername: selectedAssignee.username,
          stepLabel: gate.stepLabel,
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
        description: `Sent to ${selectedAssignee.name} (${selectedAssignee.mobile}). Valid 30 minutes.`,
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
      toast({
        title: "Send OTP first",
        description: "Select the assigned person and send the OTP, then verify.",
        variant: "destructive",
      })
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
      let verifiedBy: { label?: string; mobile?: string } = {}
      if (useApi) {
        const res: any = await api.approvalOtp.verify({
          quotationId: gate.quotationId,
          otp: otpTrim,
          purpose: OTP_PURPOSE,
        })
        const d = res?.data ?? res ?? {}
        verifiedBy = {
          label: String(d.recipientLabel || d.byLabel || "").trim() || undefined,
          mobile: String(d.mobileNumber || d.mobile || "").trim() || undefined,
        }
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
      // Customer timeline: remember who verified this step.
      recordStepOtpVerification({
        quotationId: gate.quotationId,
        purpose: OTP_PURPOSE,
        stepLabel: gate.stepLabel,
        byLabel: verifiedBy.label || selectedAssignee?.name || "Assigned person",
        byMobile: verifiedBy.mobile || selectedAssignee?.mobile,
        byUserId: selectedAssignee?.id,
      })
      toast({
        title: "OTP verified",
        description: `Verified · ${selectedAssignee?.name || "assigned person"}. Moving to the next step…`,
      })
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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>OTP required</DialogTitle>
          <DialogDescription>
            {gate ? (
              <>
                <span className="font-medium text-foreground">{gate.stepLabel}</span>
                {gate.customerLabel ? ` · ${gate.customerLabel}` : ""} · {gate.quotationId}
                <br />
                The OTP is sent to the assigned person. Select who, send, then enter the 4-digit code.
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="metering-step-otp-assignee">Assigned person ({accessLabel} access)</Label>
            <Select
              value={assigneeId}
              onValueChange={(v) => {
                setAssigneeId(v)
                setSent(false)
                setCode("")
              }}
              disabled={verifying || sending}
            >
              <SelectTrigger id="metering-step-otp-assignee">
                <SelectValue placeholder={loadingAssignees ? "Loading…" : "Select person"} />
              </SelectTrigger>
              <SelectContent>
                {assignees.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name} · {a.mobile}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!loadingAssignees && assignees.length === 0 ? (
              <p className="text-[11px] text-destructive">
                No active user with {accessLabel} access and a mobile number was found. Add one in Admin → Users.
              </p>
            ) : selectedAssignee ? (
              <p className="text-[11px] text-muted-foreground">
                OTP will be sent to {selectedAssignee.name} ({selectedAssignee.mobile}).
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={sending || verifying || !selectedAssignee}
              onClick={() => void handleSend()}
            >
              {sending ? "Sending…" : sent ? "Resend OTP" : "Send OTP"}
            </Button>
            {sent ? <span className="text-[11px] text-muted-foreground">OTP sent — enter code below</span> : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="metering-step-otp-code">Enter OTP</Label>
            <Input
              id="metering-step-otp-code"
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

  return { requestOtp, otpDialog }
}

/** OTP for every forward Metering step (sent to a user with Metering access). */
export function useMeteringStepOtp(options?: { useApi?: boolean; assignees?: OtpAssignee[] }) {
  return useAssigneeOtp({
    ...options,
    purpose: "metering_step",
    accessKey: "metering",
    accessLabel: "Metering",
  })
}

/** OTP when Installation is submitted (sent to a user with Installation access). */
export function useInstallationSubmitOtp(options?: {
  useApi?: boolean
  assignees?: OtpAssignee[]
  fallbackAssignees?: OtpAssignee[]
}) {
  return useAssigneeOtp({
    ...options,
    purpose: "installation_submit",
    accessKey: "installation",
    accessLabel: "Installation",
  })
}
