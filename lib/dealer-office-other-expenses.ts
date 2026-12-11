/**
 * Other expense — Dealer Office dealers only.
 * Dealer submits lines → Accounts approves → approved total is added to that file’s profit.
 */

import { useEffect, useState } from "react"
import { api } from "@/lib/api"
import {
  pickSubvendorListFromApi,
  readAdminSubvendors,
  writeAdminSubvendors,
} from "@/lib/admin-subvendors"

export type OtherExpenseVerification = "pending" | "approved" | "rejected"

export type OtherExpenseLine = {
  description: string
  amount: number
  proofUrl?: string
  proofName?: string
}

export type DealerOfficeOtherExpenseRecord = {
  quotationId: string
  dealerId?: string
  customerName?: string
  customerMobile?: string
  dealerName?: string
  lines: OtherExpenseLine[]
  total: number
  verification: OtherExpenseVerification
  submittedAt: string
  submittedByLabel?: string
  proofUrl?: string
  proofName?: string
  verifiedAt?: string
  verifiedByLabel?: string
  verifyRemarks?: string
}

const STORAGE_KEY = "dealerOfficeOtherExpenses"

function readMap(): Record<string, DealerOfficeOtherExpenseRecord> {
  if (typeof window === "undefined") return {}
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    return parsed as Record<string, DealerOfficeOtherExpenseRecord>
  } catch {
    return {}
  }
}

function writeMap(map: Record<string, DealerOfficeOtherExpenseRecord>) {
  if (typeof window === "undefined") return
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
}

export function isDealerOfficeDealer(dealerId?: string | null): boolean {
  const id = String(dealerId || "").trim()
  if (!id) return false
  return readAdminSubvendors().some(
    (row) => row.kind === "office_inside" && String(row.dealerId || "").trim() === id,
  )
}

/** Dealer Office tab is only for office-inside dealers. Resolves from cache, then API. */
export function useDealerOfficePerson(dealerId?: string | null): boolean {
  const [office, setOffice] = useState(false)

  useEffect(() => {
    let cancelled = false
    const id = String(dealerId || "").trim()
    if (!id) {
      setOffice(false)
      return
    }
    if (isDealerOfficeDealer(id)) setOffice(true)

    const load = async () => {
      try {
        const res = await api.admin.subvendors.getAll({ kind: "office_inside" })
        const rows = pickSubvendorListFromApi(res)
        if (rows.length) {
          const rest = readAdminSubvendors().filter((row) => row.kind !== "office_inside")
          writeAdminSubvendors([...rows, ...rest])
        }
        if (!cancelled) {
          setOffice(
            rows.some((row) => String(row.dealerId || "").trim() === id) || isDealerOfficeDealer(id),
          )
        }
        return
      } catch {
        // Dealer login may not be allowed to list admin subvendors.
      }
      try {
        const res = await api.dealers.getDealerOffice()
        const body = (res && typeof res === "object" ? res : {}) as Record<string, unknown>
        const nested =
          body.data && typeof body.data === "object" && !Array.isArray(body.data)
            ? (body.data as Record<string, unknown>)
            : body
        const flag = nested.dealerOffice ?? nested.officeInside ?? nested.isDealerOffice
        if (!cancelled) setOffice(flag === true || flag === "true" || flag === 1 || flag === "1")
      } catch {
        if (!cancelled) setOffice(isDealerOfficeDealer(id))
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [dealerId])

  return office
}

export function listDealerOfficeOtherExpenses(): DealerOfficeOtherExpenseRecord[] {
  return Object.values(readMap()).sort((a, b) =>
    String(b.submittedAt || "").localeCompare(String(a.submittedAt || "")),
  )
}

export function getDealerOfficeOtherExpense(
  quotationId: string,
): DealerOfficeOtherExpenseRecord | null {
  const id = String(quotationId || "").trim()
  if (!id) return null
  return readMap()[id] || null
}

/** Approved amount added to Dealer Office profit. Pending / rejected = 0. */
export function approvedDealerOfficeOtherExpenseTotal(quotationId: string): number {
  const row = getDealerOfficeOtherExpense(quotationId)
  if (!row || row.verification !== "approved") return 0
  return Math.max(0, Math.round(Number(row.total) || 0))
}

function normalizeLines(
  lines: Array<{
    description?: string
    amount?: string | number
    proofUrl?: string
    proofName?: string
  }>,
): OtherExpenseLine[] {
  return lines
    .map((line) => ({
      description: String(line.description || "").trim(),
      amount: Math.max(0, Math.round(Number(line.amount) || 0)),
      proofUrl: String(line.proofUrl || "").trim() || undefined,
      proofName: String(line.proofName || "").trim() || undefined,
    }))
    .filter((line) => line.amount > 0)
}

export function submitDealerOfficeOtherExpense(opts: {
  quotationId: string
  dealerId?: string
  customerName?: string
  customerMobile?: string
  dealerName?: string
  submittedByLabel?: string
  proofUrl?: string
  proofName?: string
  lines: Array<{
    description?: string
    amount?: string | number
    proofUrl?: string
    proofName?: string
  }>
}): DealerOfficeOtherExpenseRecord | null {
  const quotationId = String(opts.quotationId || "").trim()
  const lines = normalizeLines(opts.lines)
  if (!quotationId || lines.length === 0) return null
  const total = lines.reduce((sum, line) => sum + line.amount, 0)
  const map = readMap()
  const prev = map[quotationId]
  const nextProof = String(opts.proofUrl || prev?.proofUrl || "").trim()
  const same =
    prev &&
    prev.lines.length === lines.length &&
    prev.lines.every(
      (line, index) =>
        line.description === lines[index]?.description &&
        line.amount === lines[index]?.amount &&
        String(line.proofUrl || "") === String(lines[index]?.proofUrl || ""),
    ) &&
    String(prev.proofUrl || "") === nextProof
  const row: DealerOfficeOtherExpenseRecord = {
    quotationId,
    dealerId: opts.dealerId || prev?.dealerId,
    customerName: opts.customerName || prev?.customerName,
    customerMobile: opts.customerMobile || prev?.customerMobile,
    dealerName: opts.dealerName || prev?.dealerName,
    lines,
    total,
    verification: same ? prev.verification : "pending",
    submittedAt: same ? prev.submittedAt : new Date().toISOString(),
    submittedByLabel: opts.submittedByLabel || prev?.submittedByLabel,
    proofUrl: nextProof || undefined,
    proofName: opts.proofName || prev?.proofName,
    verifiedAt: same ? prev.verifiedAt : undefined,
    verifiedByLabel: same ? prev.verifiedByLabel : undefined,
    verifyRemarks: same ? prev.verifyRemarks : undefined,
  }
  map[quotationId] = row
  writeMap(map)
  return row
}

export function verifyDealerOfficeOtherExpense(opts: {
  quotationId: string
  decision: "approved" | "rejected"
  byLabel?: string
  remarks?: string
}): DealerOfficeOtherExpenseRecord | null {
  const quotationId = String(opts.quotationId || "").trim()
  const map = readMap()
  const prev = map[quotationId]
  if (!prev) return null
  const row: DealerOfficeOtherExpenseRecord = {
    ...prev,
    verification: opts.decision,
    verifiedAt: new Date().toISOString(),
    verifiedByLabel: opts.byLabel,
    verifyRemarks: opts.remarks?.trim() || undefined,
  }
  map[quotationId] = row
  writeMap(map)
  return row
}
