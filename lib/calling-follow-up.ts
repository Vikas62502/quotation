import { isSocialMediaCallingLead } from "@/lib/google-sheets-social-leads"
import { cleanFreeCallRemark, parseTaggedCallRemark } from "@/lib/calling-remark-payload"

export const FOLLOW_UP_STAGE_COUNT = 7
export const FOLLOW_UP_REMINDER_MINUTES = 10
export const FOLLOW_UP_CACHE_KEY = "chairbordDealerFollowUps"
export const FOLLOW_UP_REMINDER_SENT_KEY = "chairbordFollowUpRemindersSent"
export const FOLLOW_UP_STAGE_STORE_KEY = "chairbordFollowUpStages"
export const QUOTATION_CALLING_LEAD_KEY = "quotationCallingLeadId"

export const CUSTOM_LEAD_SOURCE_OPTIONS = [
  { value: "social_media", label: "Social Media" },
  { value: "reference", label: "Reference" },
  { value: "deepcall", label: "DeepCall" },
  { value: "whatsapp_ads", label: "Whats app ads" },
] as const

export type FollowUpLeadLike = {
  id?: string
  name?: string
  mobile?: string
  nextFollowUpAt?: string
  callRemark?: string
  customerNote?: string
  leadSource?: string
  campaignName?: string
  sourceType?: string
  platform?: string
  followUpStage?: number
}

export type CachedFollowUp = {
  id: string
  name: string
  mobile: string
  nextFollowUpAt: string
  lastMessage: string
  leadSource?: string
  campaignName?: string
  social: boolean
  stage: number
}

export function customLeadSourceLabel(value?: string | null) {
  const key = String(value || "")
    .trim()
    .toLowerCase()
  return CUSTOM_LEAD_SOURCE_OPTIONS.find((row) => row.value === key)?.label || ""
}

export function isSocialFollowUpLead(lead: FollowUpLeadLike | null | undefined) {
  if (!lead) return false
  const source = String(lead.leadSource || "")
    .trim()
    .toLowerCase()
  if (source === "social_media" || source === "social") return true
  return isSocialMediaCallingLead(lead)
}

export function followUpLastMessage(lead: FollowUpLeadLike | null | undefined) {
  if (!lead) return ""
  const tagged = parseTaggedCallRemark(lead.callRemark || "")
  const free = cleanFreeCallRemark(tagged.remark || "")
  return free || String(lead.customerNote || "").trim() || String(lead.callRemark || "").trim()
}

export function clampFollowUpStage(value: unknown) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(FOLLOW_UP_STAGE_COUNT, n)
}

export function followUpStageLabel(stage: number) {
  return `Follow-up ${clampFollowUpStage(stage)}/${FOLLOW_UP_STAGE_COUNT}`
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore quota / private-mode failures.
  }
}

export function readStoredFollowUpStage(mobile?: string) {
  const digits = String(mobile || "").replace(/\D/g, "").slice(-10)
  if (digits.length < 8) return 0
  const map = readJson<Record<string, number>>(FOLLOW_UP_STAGE_STORE_KEY, {})
  return clampFollowUpStage(map[digits] || 0) === 1 && !map[digits] ? 0 : Number(map[digits] || 0)
}

export function writeStoredFollowUpStage(mobile: string | undefined, stage: number) {
  const digits = String(mobile || "").replace(/\D/g, "").slice(-10)
  if (digits.length < 8) return
  const map = readJson<Record<string, number>>(FOLLOW_UP_STAGE_STORE_KEY, {})
  map[digits] = clampFollowUpStage(stage)
  writeJson(FOLLOW_UP_STAGE_STORE_KEY, map)
}

export function bumpStoredFollowUpStage(mobile?: string) {
  const current = readStoredFollowUpStage(mobile)
  const next = clampFollowUpStage((current || 0) + 1)
  writeStoredFollowUpStage(mobile, next)
  return next
}

export function resolveFollowUpStage(lead: FollowUpLeadLike, historyCount = 0) {
  if (lead.followUpStage) return clampFollowUpStage(lead.followUpStage)
  const stored = readStoredFollowUpStage(lead.mobile)
  if (stored) return clampFollowUpStage(stored)
  if (historyCount > 0) return clampFollowUpStage(historyCount)
  return 1
}

export function isFollowUpToday(iso?: string, now = new Date()) {
  if (!iso) return false
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return false
  return (
    at.getFullYear() === now.getFullYear() &&
    at.getMonth() === now.getMonth() &&
    at.getDate() === now.getDate()
  )
}

export function followUpReminderKey(lead: FollowUpLeadLike, kind: "soon" | "due") {
  return `${kind}:${lead.id || lead.mobile || "lead"}:${lead.nextFollowUpAt || ""}`
}

export function readSentFollowUpReminders(): Record<string, true> {
  return readJson<Record<string, true>>(FOLLOW_UP_REMINDER_SENT_KEY, {})
}

export function markFollowUpReminderSent(key: string) {
  const map = readSentFollowUpReminders()
  map[key] = true
  writeJson(FOLLOW_UP_REMINDER_SENT_KEY, map)
}

export function cacheDealerFollowUps(rows: CachedFollowUp[]) {
  writeJson(FOLLOW_UP_CACHE_KEY, rows)
}

export function readCachedDealerFollowUps(): CachedFollowUp[] {
  const rows = readJson<CachedFollowUp[]>(FOLLOW_UP_CACHE_KEY, [])
  return Array.isArray(rows) ? rows : []
}

export function toCachedFollowUp(lead: FollowUpLeadLike, historyCount = 0): CachedFollowUp | null {
  const nextFollowUpAt = String(lead.nextFollowUpAt || "").trim()
  if (!nextFollowUpAt || Number.isNaN(new Date(nextFollowUpAt).getTime())) return null
  return {
    id: String(lead.id || lead.mobile || nextFollowUpAt),
    name: String(lead.name || "Lead").trim() || "Lead",
    mobile: String(lead.mobile || "").trim(),
    nextFollowUpAt,
    lastMessage: followUpLastMessage(lead),
    leadSource: lead.leadSource,
    campaignName: lead.campaignName,
    social: isSocialFollowUpLead(lead),
    stage: resolveFollowUpStage(lead, historyCount),
  }
}

export function followUpReminderMessage(lead: CachedFollowUp, kind: "soon" | "due") {
  const when = new Date(lead.nextFollowUpAt)
  const time = Number.isNaN(when.getTime())
    ? ""
    : when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  const prefix = kind === "soon" ? `Follow-up in ${FOLLOW_UP_REMINDER_MINUTES} min` : "Follow-up due now"
  const last = lead.lastMessage ? ` Last msg: ${lead.lastMessage}` : ""
  return `${prefix}: ${lead.name}${lead.mobile ? ` (${lead.mobile})` : ""}${time ? ` at ${time}` : ""}. ${followUpStageLabel(lead.stage)}.${last}`
}

export function pickCreatedCallingLeadId(response: unknown) {
  if (!response || typeof response !== "object") return ""
  const root = response as Record<string, unknown>
  const nested =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null
  const lead =
    (root.lead && typeof root.lead === "object" ? (root.lead as Record<string, unknown>) : null) ||
    (root.currentLead && typeof root.currentLead === "object"
      ? (root.currentLead as Record<string, unknown>)
      : null) ||
    (nested?.lead && typeof nested.lead === "object" ? (nested.lead as Record<string, unknown>) : null) ||
    nested ||
    root
  return String(lead.id || lead.leadId || lead.lead_id || root.id || "").trim()
}

export function rememberQuotationCallingLeadId(leadId?: string) {
  if (typeof window === "undefined") return
  const id = String(leadId || "").trim()
  if (!id) return
  try {
    sessionStorage.setItem(QUOTATION_CALLING_LEAD_KEY, id)
  } catch {
    // ignore
  }
}

export function readQuotationCallingLeadId() {
  if (typeof window === "undefined") return ""
  try {
    return String(sessionStorage.getItem(QUOTATION_CALLING_LEAD_KEY) || "").trim()
  } catch {
    return ""
  }
}

export function clearQuotationCallingLeadId() {
  if (typeof window === "undefined") return
  try {
    sessionStorage.removeItem(QUOTATION_CALLING_LEAD_KEY)
  } catch {
    // ignore
  }
}

let followUpAudioCtx: AudioContext | null = null

function getFollowUpAudioContext() {
  if (typeof window === "undefined") return null
  const Ctor =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!followUpAudioCtx) followUpAudioCtx = new Ctor()
  return followUpAudioCtx
}

export function unlockFollowUpAlertSound() {
  const ctx = getFollowUpAudioContext()
  if (ctx?.state === "suspended") void ctx.resume()
}

export function playFollowUpAlertSound() {
  const ctx = getFollowUpAudioContext()
  if (!ctx) return
  const start = () => {
    const now = ctx.currentTime
    ;[880, 1175].forEach((freq, index) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.value = freq
      const at = now + index * 0.16
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(at)
      osc.stop(at + 0.24)
    })
    try {
      ;(window as Window & { __followUpAlertSoundPlayed?: number }).__followUpAlertSoundPlayed = Date.now()
    } catch {
      // ignore
    }
  }
  if (ctx.state === "suspended") {
    void ctx.resume().then(start).catch(() => {})
    return
  }
  start()
}
