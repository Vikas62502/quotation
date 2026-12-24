import type { Quotation } from "@/lib/quotation-context"
import { getJourneyFilterDate } from "@/lib/customer-journey"
import {
  FULL_JOURNEY_STAGE_LABELS,
  buildFullCustomerJourneyRows,
  type FullJourneyStageKey,
  type JourneyCallingAction,
} from "@/lib/full-customer-journey"
import { journeyMobileKey } from "@/lib/journey-calling-actions"
import {
  classifyCallingActionSummaryBucket,
  classifyCallingConnection,
} from "@/lib/calling-action-summary"
import { readQuotationCallingLeadId } from "@/lib/journey-calling-actions"

export type DemapUploadedLead = {
  id?: string
  leadId?: string
  customerName?: string
  customerMobile?: string
  dealerName?: string
  uploadedAt?: string
}

export type DemapLeadRow = {
  id: string
  date: string
  customerName: string
  customerMobile: string
  dealerName: string
  stage: string
  outcome: string
  leadId: string
  quotationId: string
  demapped: boolean
}

export function ymdFromValue(value: string | undefined | null): string {
  const raw = String(value || "").trim()
  if (!raw) return ""
  const iso = raw.match(/^(\d{4}-\d{2}-\d{2})/)
  if (iso) return iso[1]
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (dmy) {
    const day = dmy[1].padStart(2, "0")
    const month = dmy[2].padStart(2, "0")
    return `${dmy[3]}-${month}-${day}`
  }
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return ""
  const year = parsed.getFullYear()
  const month = String(parsed.getMonth() + 1).padStart(2, "0")
  const day = String(parsed.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function currentStage(stages: Record<FullJourneyStageKey, string>): string {
  const order: FullJourneyStageKey[] = [
    "finalConfirmation",
    "metering",
    "installation",
    "adminApproval",
    "quotation",
    "callingAction",
    "callingData",
  ]
  for (const key of order) {
    const status = stages[key]
    if (status === "completed" || status === "in_progress") return FULL_JOURNEY_STAGE_LABELS[key]
  }
  return FULL_JOURNEY_STAGE_LABELS.callingData
}

export function ymdInRange(value: string | undefined | null, fromDate: string, toDate: string): boolean {
  const ymd = ymdFromValue(value)
  if (!ymd) return false
  const from = fromDate <= toDate ? fromDate : toDate
  const to = fromDate <= toDate ? toDate : fromDate
  return ymd >= from && ymd <= to
}

function latestCallingAction(actions: JourneyCallingAction[]): JourneyCallingAction | undefined {
  if (actions.length === 0) return undefined
  return [...actions].sort(
    (a, b) => new Date(b.actionAt || 0).getTime() - new Date(a.actionAt || 0).getTime(),
  )[0]
}

/** Demap keeps not-connected leads, and connected leads marked not interested. Follow-up and interested stay out. */
export function demapOutcomeForActions(actions: JourneyCallingAction[]): string | null {
  const latest = latestCallingAction(actions)
  if (!latest) return "Not connected"
  if (classifyCallingConnection(latest) === "not_connected") return "Not connected"
  if (classifyCallingActionSummaryBucket(latest) === "notInterested") return "Not interested"
  return null
}

function quotationOnDate(quotation: Quotation, fromDate: string, toDate: string): boolean {
  const filterDate = getJourneyFilterDate(quotation)
  if (filterDate && ymdInRange(filterDate.toISOString(), fromDate, toDate)) return true
  const raw = quotation as unknown as Record<string, unknown>
  return ymdInRange(String(quotation.createdAt || raw.created_at || ""), fromDate, toDate)
}

export function readUploadedLead(row: unknown, uploadedAt?: string): DemapUploadedLead | null {
  if (!row || typeof row !== "object") return null
  const record = row as Record<string, unknown>
  const mobile = String(
    record.mobile || record.customerMobile || record.phone || record.phoneNumber || "",
  ).trim()
  const name = String(record.name || record.customerName || record.fullName || "").trim()
  if (!mobile && !name) return null
  return {
    id: String(record.id || record.leadId || record.lead_id || ""),
    leadId: String(record.leadId || record.lead_id || record.id || ""),
    customerName: name,
    customerMobile: mobile,
    dealerName: String(record.assignedDealerName || record.dealerName || record.dealer_name || ""),
    uploadedAt: String(record.uploadedAt || record.createdAt || uploadedAt || ""),
  }
}

export function buildDemapRows(input: {
  date?: string
  fromDate?: string
  toDate?: string
  quotations: Quotation[]
  callingActions: JourneyCallingAction[]
  uploadedLeads?: DemapUploadedLead[]
  demappedMobiles?: Set<string>
}): DemapLeadRow[] {
  const fromDate = input.fromDate || input.date || ""
  const toDate = input.toDate || input.date || fromDate
  const date = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`
  const demapped = input.demappedMobiles || new Set<string>()
  const quotedLeadIds = new Set<string>()
  for (const quotation of input.quotations) {
    const leadId = readQuotationCallingLeadId(quotation as unknown as Record<string, unknown>)
    if (leadId) quotedLeadIds.add(leadId)
  }
  const byMobile = new Map<string, DemapLeadRow>()
  const actionsByMobile = new Map<string, JourneyCallingAction[]>()
  for (const action of input.callingActions) {
    const mobile = journeyMobileKey(action.customerMobile)
    if (!mobile) continue
    const list = actionsByMobile.get(mobile) || []
    list.push(action)
    actionsByMobile.set(mobile, list)
  }

  const journeyRows = buildFullCustomerJourneyRows({
    quotations: input.quotations,
    callingActions: input.callingActions,
  })
  for (const row of journeyRows) {
    const actionOnDate = row.callingActions.some((action) => ymdInRange(action.actionAt, fromDate, toDate))
    const latestOnDate = ymdInRange(row.latestAt, fromDate, toDate)
    const quotationOnSelectedDate = row.quotation ? quotationOnDate(row.quotation, fromDate, toDate) : false
    if (!actionOnDate && !latestOnDate && !quotationOnSelectedDate) continue
    const mobile = journeyMobileKey(row.customerMobile)
    if (!mobile) continue
    const rowActions = row.callingActions.length > 0 ? row.callingActions : actionsByMobile.get(mobile) || []
    if (rowActions.length === 0 && (row.quotationId || row.quotation)) continue
    const outcome = demapOutcomeForActions(rowActions)
    if (!outcome) continue
    if (row.leadId && quotedLeadIds.has(row.leadId)) continue
    byMobile.set(mobile, {
      id: mobile,
      date,
      customerName: row.customerName,
      customerMobile: row.customerMobile,
      dealerName: row.dealerName || "",
      stage: currentStage(row.stages),
      outcome,
      leadId: row.leadId || "",
      quotationId: row.quotationId || "",
      demapped: demapped.has(mobile),
    })
  }

  for (const action of input.callingActions) {
    if (!ymdInRange(action.actionAt, fromDate, toDate)) continue
    const mobile = journeyMobileKey(action.customerMobile)
    if (!mobile || byMobile.has(mobile)) continue
    const outcome = demapOutcomeForActions(actionsByMobile.get(mobile) || [action])
    if (!outcome) continue
    if (action.leadId && quotedLeadIds.has(String(action.leadId))) continue
    byMobile.set(mobile, {
      id: mobile,
      date,
      customerName: String(action.customerName || "").trim() || "—",
      customerMobile: String(action.customerMobile || ""),
      dealerName: String(action.dealerName || ""),
      stage: "Calling Data",
      outcome,
      leadId: String(action.leadId || ""),
      quotationId: "",
      demapped: demapped.has(mobile),
    })
  }

  for (const lead of input.uploadedLeads || []) {
    if (lead.uploadedAt && ymdFromValue(lead.uploadedAt) && !ymdInRange(lead.uploadedAt, fromDate, toDate)) continue
    const mobile = journeyMobileKey(lead.customerMobile)
    if (!mobile || byMobile.has(mobile)) continue
    const outcome = demapOutcomeForActions(actionsByMobile.get(mobile) || [])
    if (!outcome) continue
    const uploadedLeadId = String(lead.leadId || lead.id || "")
    if (uploadedLeadId && quotedLeadIds.has(uploadedLeadId)) continue
    byMobile.set(mobile, {
      id: mobile,
      date,
      customerName: String(lead.customerName || "").trim() || "—",
      customerMobile: String(lead.customerMobile || ""),
      dealerName: String(lead.dealerName || ""),
      stage: "Calling Data",
      outcome,
      leadId: String(lead.leadId || lead.id || ""),
      quotationId: "",
      demapped: demapped.has(mobile),
    })
  }

  return [...byMobile.values()].sort((a, b) => a.customerName.localeCompare(b.customerName))
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ""
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"'
        index += 1
      } else {
        quoted = !quoted
      }
      continue
    }
    if (char === "," && !quoted) {
      cells.push(current.trim())
      current = ""
      continue
    }
    current += char
  }
  cells.push(current.trim())
  return cells
}

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "")
}

function csvMobile(value: string): string {
  const digits = value.replace(/\D/g, "")
  if (digits.length >= 10) return digits.slice(-10)
  return digits
}

export function parseDemapCsv(text: string, fallbackDate: string): DemapLeadRow[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length === 0) return []
  const first = splitCsvLine(lines[0]).map(headerKey)
  const hasHeader = first.some((cell) => ["mobile", "customermobile", "phone", "leadid", "name", "customername"].includes(cell))
  const headers = hasHeader ? first : []
  const dataLines = hasHeader ? lines.slice(1) : lines
  const column = (cells: string[], names: string[], fallbackIndex: number) => {
    for (const name of names) {
      const index = headers.indexOf(name)
      if (index >= 0) return cells[index] || ""
    }
    return headers.length === 0 ? cells[fallbackIndex] || "" : ""
  }
  const rows: DemapLeadRow[] = []
  const seen = new Set<string>()
  for (const line of dataLines) {
    const cells = splitCsvLine(line)
    const mobile = csvMobile(column(cells, ["mobile", "customermobile", "phone", "phonenumber", "contact"], hasHeader ? -1 : 0))
    const leadId = column(cells, ["leadid", "lead"], hasHeader ? -1 : 1).trim()
    const usableMobile = mobile.length === 10 ? mobile : ""
    if (!usableMobile && !leadId) continue
    const demappedRaw = column(cells, ["demapped"], -1).trim().toLowerCase()
    if (demappedRaw === "yes" || demappedRaw === "true" || demappedRaw === "1") continue
    const key = leadId || usableMobile
    if (seen.has(key)) continue
    seen.add(key)
    const outcomeRaw = column(cells, ["outcome", "eligibility"], -1)
    rows.push({
      id: leadId || usableMobile,
      date: column(cells, ["date"], -1) || fallbackDate,
      customerName: column(cells, ["name", "customername", "customer"], hasHeader ? -1 : 2) || "—",
      customerMobile: usableMobile,
      dealerName: column(cells, ["dealer", "dealername"], -1),
      stage: column(cells, ["stage"], -1) || "Calling Data",
      outcome: outcomeRaw.toLowerCase().includes("not interested") || outcomeRaw.toLowerCase().includes("not_interested") ? "Not interested" : "Not connected",
      leadId,
      quotationId: column(cells, ["quotationid", "quotation"], -1),
      demapped: false,
    })
  }
  return rows
}

export function demapRowsToCsv(rows: DemapLeadRow[]): string {
  const header = ["Date", "Name", "Mobile", "Dealer", "Stage", "Outcome", "Lead Id", "Quotation Id", "Demapped"]
  const escape = (value: string) => `"${String(value || "").replace(/"/g, '""')}"`
  const lines = [
    header.join(","),
    ...rows.map((row) =>
      [
        row.date,
        row.customerName,
        row.customerMobile,
        row.dealerName,
        row.stage,
        row.outcome,
        row.leadId,
        row.quotationId,
        row.demapped ? "Yes" : "No",
      ]
        .map(escape)
        .join(","),
    ),
  ]
  return lines.join("\n")
}
