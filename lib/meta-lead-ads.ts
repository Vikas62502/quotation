/**
 * Meta Lead Ads frontend contracts.
 * Matches GET/POST /api/meta payloads after the shared API client unwraps `data`.
 */

export type MetaLeadFieldAnswer = {
  name?: string | null
  values?: string[] | null
}

export type MetaLeadFieldData = MetaLeadFieldAnswer[] | null

export type MetaLeadForm = {
  id: string
  name: string | null
  status: string | null
}

export type MetaLeadAdLead = {
  id: string
  metaLeadId: string
  pageId: string | null
  formId: string | null
  formName: string | null
  fullName: string | null
  phoneNumber: string | null
  email: string | null
  fieldData: MetaLeadFieldData
  createdTime: string | null
  adId: string | null
  adName: string | null
  campaignId: string | null
  campaignName: string | null
  adsetId: string | null
  createdAt: string | null
  updatedAt: string | null
  assignedDealerId: string | null
  assignedDealerName: string | null
  priority: string | null
}

export type MetaLeadFormAssignment = {
  formId: string
  formName: string | null
  enabled: boolean
  dealerIds: string[]
  activeLimitPerDealer: number
  batchId: string | null
  imported: number
  assigned: number
  unassigned: number
}

export type MetaLeadPagination = {
  page: number
  limit: number
  total: number
  totalPages: number
}

export type MetaLeadFormsResult = {
  forms: MetaLeadForm[]
}

export type MetaLeadFormLeadsResult = {
  formId: string
  leads: MetaLeadAdLead[]
  pagination: MetaLeadPagination
  unchanged: boolean
  delta: boolean
  revision: string | null
  checkedAt: string | null
}

export type MetaLeadPageAuth = {
  configured: boolean
  authenticated: boolean
  pageId: string | null
  pageName: string | null
  reason: string | null
}

export type MetaLeadSyncResult = {
  fetched: number
  inserted: number
  updated: number
  unchanged: number
  failed: number
}

export const META_LEAD_PAGE_SIZES = [20, 50, 100] as const
export type MetaLeadPageSize = (typeof META_LEAD_PAGE_SIZES)[number]
export const META_LEAD_DEFAULT_PAGE_SIZE: MetaLeadPageSize = 20

export class MetaLeadAdsContractError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MetaLeadAdsContractError"
  }
}

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

const asNullableString = (value: unknown): string | null => {
  if (value == null) return null
  if (value instanceof Date) return value.toISOString()
  const text = String(value).trim()
  return text ? text : null
}

const asRequiredString = (value: unknown, field: string): string => {
  const text = asNullableString(value)
  if (!text) {
    throw new MetaLeadAdsContractError(`Meta Lead Ads contract mismatch: missing ${field}.`)
  }
  return text
}

const asFiniteNumber = (value: unknown, field: string): number => {
  const n = Number(value)
  if (!Number.isFinite(n)) {
    throw new MetaLeadAdsContractError(`Meta Lead Ads contract mismatch: ${field} is not a number.`)
  }
  return n
}

const asBoolean = (value: unknown, field: string): boolean => {
  if (typeof value !== "boolean") {
    throw new MetaLeadAdsContractError(`Meta Lead Ads contract mismatch: ${field} is not a boolean.`)
  }
  return value
}

function parseFieldData(value: unknown): MetaLeadFieldData {
  if (value == null) return null
  if (!Array.isArray(value)) {
    throw new MetaLeadAdsContractError("Meta Lead Ads contract mismatch: fieldData must be an array or null.")
  }
  return value.map((entry) => {
    if (entry == null || typeof entry !== "object" || Array.isArray(entry)) {
      return { name: null, values: null }
    }
    const row = entry as Record<string, unknown>
    const values = Array.isArray(row.values) ? row.values.map((item) => String(item ?? "")) : null
    return {
      name: asNullableString(row.name),
      values,
    }
  })
}

function parseForm(value: unknown): MetaLeadForm {
  const row = asRecord(value)
  if (!row) {
    throw new MetaLeadAdsContractError("Meta Lead Ads contract mismatch: form row is not an object.")
  }
  return {
    id: asRequiredString(row.id, "form.id"),
    name: asNullableString(row.name),
    status: asNullableString(row.status),
  }
}

function parseLead(value: unknown): MetaLeadAdLead {
  const row = asRecord(value)
  if (!row) {
    throw new MetaLeadAdsContractError("Meta Lead Ads contract mismatch: lead row is not an object.")
  }
  return {
    id: asRequiredString(row.id, "lead.id"),
    metaLeadId: asRequiredString(row.metaLeadId, "lead.metaLeadId"),
    pageId: asNullableString(row.pageId),
    formId: asNullableString(row.formId),
    formName: asNullableString(row.formName),
    fullName: asNullableString(row.fullName),
    phoneNumber: asNullableString(row.phoneNumber),
    email: asNullableString(row.email),
    fieldData: parseFieldData(row.fieldData),
    createdTime: asNullableString(row.createdTime),
    adId: asNullableString(row.adId),
    adName: asNullableString(row.adName),
    campaignId: asNullableString(row.campaignId),
    campaignName: asNullableString(row.formName) || asNullableString(row.campaignName),
    adsetId: asNullableString(row.adsetId),
    createdAt: asNullableString(row.createdAt),
    updatedAt: asNullableString(row.updatedAt),
    assignedDealerId: asNullableString(row.assignedDealerId ?? row.assigned_dealer_id),
    assignedDealerName: asNullableString(row.assignedDealerName ?? row.assigned_dealer_name),
    priority: asNullableString(row.priority),
  }
}

export function parseMetaLeadFormAssignment(payload: unknown): MetaLeadFormAssignment {
  const row = asRecord(payload)
  if (!row) {
    throw new MetaLeadAdsContractError("Meta Lead Ads contract mismatch: assignment response must be an object.")
  }
  const dealerIds = Array.isArray(row.dealerIds)
    ? row.dealerIds.map((id) => String(id || "").trim()).filter(Boolean)
    : Array.isArray(row.dealer_ids)
      ? row.dealer_ids.map((id) => String(id || "").trim()).filter(Boolean)
      : []
  return {
    formId: asRequiredString(row.formId ?? row.form_id, "assignment.formId"),
    formName: asNullableString(row.formName ?? row.form_name),
    enabled: row.enabled === true,
    dealerIds,
    activeLimitPerDealer: asFiniteNumber(row.activeLimitPerDealer ?? row.active_limit_per_dealer ?? 1, "activeLimitPerDealer"),
    batchId: asNullableString(row.batchId ?? row.batch_id),
    imported: asFiniteNumber(row.imported ?? 0, "imported"),
    assigned: asFiniteNumber(row.assigned ?? 0, "assigned"),
    unassigned: asFiniteNumber(row.unassigned ?? 0, "unassigned"),
  }
}

export function parseMetaLeadFormsResponse(payload: unknown): MetaLeadFormsResult {
  const row = asRecord(payload)
  if (!row || !Array.isArray(row.forms)) {
    throw new MetaLeadAdsContractError("Meta Lead Ads contract mismatch: lead forms response must include data.forms.")
  }
  return { forms: row.forms.map(parseForm) }
}

export function parseMetaLeadFormLeadsResponse(payload: unknown): MetaLeadFormLeadsResult {
  const row = asRecord(payload)
  if (!row || !Array.isArray(row.leads)) {
    throw new MetaLeadAdsContractError("Meta Lead Ads contract mismatch: form leads response must include data.leads.")
  }
  const pagination = asRecord(row.pagination)
  if (!pagination) {
    throw new MetaLeadAdsContractError("Meta Lead Ads contract mismatch: form leads response must include data.pagination.")
  }
  return {
    formId: asRequiredString(row.formId, "formId"),
    leads: row.leads.map(parseLead),
    pagination: {
      page: asFiniteNumber(pagination.page, "pagination.page"),
      limit: asFiniteNumber(pagination.limit, "pagination.limit"),
      total: asFiniteNumber(pagination.total, "pagination.total"),
      totalPages: asFiniteNumber(pagination.totalPages, "pagination.totalPages"),
    },
    unchanged: row.unchanged === true,
    delta: row.delta === true,
    revision: asNullableString(row.revision),
    checkedAt: asNullableString(row.checkedAt),
  }
}

export function parseMetaLeadPageAuthResponse(payload: unknown): MetaLeadPageAuth {
  const row = asRecord(payload)
  if (!row) {
    throw new MetaLeadAdsContractError("Meta Lead Ads contract mismatch: page-auth response must be an object.")
  }
  return {
    configured: asBoolean(row.configured, "configured"),
    authenticated: asBoolean(row.authenticated, "authenticated"),
    pageId: asNullableString(row.pageId),
    pageName: asNullableString(row.pageName),
    reason: asNullableString(row.reason),
  }
}

export function parseMetaLeadSyncResponse(payload: unknown): MetaLeadSyncResult {
  const row = asRecord(payload)
  if (!row) {
    throw new MetaLeadAdsContractError("Meta Lead Ads contract mismatch: sync response must be an object.")
  }
  return {
    fetched: asFiniteNumber(row.fetched, "fetched"),
    inserted: asFiniteNumber(row.inserted, "inserted"),
    updated: asFiniteNumber(row.updated, "updated"),
    unchanged: row.unchanged == null ? 0 : asFiniteNumber(row.unchanged, "unchanged"),
    failed: asFiniteNumber(row.failed, "failed"),
  }
}

export function displayMetaLeadValue(value: string | null | undefined): string {
  const text = String(value || "").trim()
  return text || "—"
}

export function formatMetaLeadDate(value: string | null | undefined): string {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
}

export function formatMetaLeadFieldAnswers(
  fieldData: MetaLeadFieldData,
): Array<{ name: string; answer: string }> {
  if (!Array.isArray(fieldData)) return []
  return fieldData.map((field, index) => {
    const values = Array.isArray(field?.values)
      ? field.values.map((item) => String(item || "").trim()).filter(Boolean)
      : []
    return {
      name: String(field?.name || "").trim() || `Field ${index + 1}`,
      answer: values.join(", ") || "—",
    }
  })
}

export function metaLeadMatchesSearch(lead: MetaLeadAdLead, query: string): boolean {
  const term = query.trim().toLowerCase()
  if (!term) return true
  return [lead.fullName, lead.phoneNumber, lead.email, lead.campaignName, lead.adName, lead.formName, lead.metaLeadId]
    .map((value) => String(value || "").toLowerCase())
    .some((value) => value.includes(term))
}

export function metaLeadFormLabel(form: MetaLeadForm): string {
  return form.name || form.id
}

export function canViewMetaLeadAds(opts: {
  role?: string | null
  username?: string | null
  access?: string[] | null
}): boolean {
  const role = String(opts.role || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-")
  const username = String(opts.username || "")
    .trim()
    .toLowerCase()
  const access = (opts.access || []).map((key) =>
    String(key || "")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_"),
  )

  const fullAdmin =
    role === "admin" ||
    role === "super-admin" ||
    role === "superadmin" ||
    access.includes("admin") ||
    username === "admin"

  if (fullAdmin) return true

  const hasHr = role === "hr" || role === "human-resources" || access.includes("hr")
  if (hasHr) return true

  return false
}

export function isMetaLeadPermissionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const code = String((error as { code?: string }).code || "")
  const message = String((error as { message?: string }).message || "").toLowerCase()
  return code === "HTTP_403" || code === "AUTH_004" || message.includes("insufficient permissions")
}
