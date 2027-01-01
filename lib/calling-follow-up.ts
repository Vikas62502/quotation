import { isSocialMediaCallingLead } from "@/lib/google-sheets-social-leads"
import { cleanFreeCallRemark, parseTaggedCallRemark } from "@/lib/calling-remark-payload"

export const FOLLOW_UP_STAGE_COUNT = 7
export const FOLLOW_UP_REMINDER_MINUTES = 10
export const FOLLOW_UP_CACHE_KEY = "chairbordDealerFollowUps"
export const FOLLOW_UP_REMINDER_SENT_KEY = "chairbordFollowUpRemindersSent"
export const FOLLOW_UP_STAGE_STORE_KEY = "chairbordFollowUpStages"
export const QUOTATION_CALLING_LEAD_KEY = "quotationCallingLeadId"

export const CUSTOM_LEAD_SOURCE_OPTIONS = [
  { value: "normal", label: "Normal lead" },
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
  social?: boolean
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
    .replace(/[\s-]+/g, "_")
  return CUSTOM_LEAD_SOURCE_OPTIONS.find((row) => row.value === key)?.label || ""
}

export function callingLeadSourceKey(lead: FollowUpLeadLike | null | undefined) {
  const source = String(lead?.leadSource || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
  if (source === "deepcall" || source === "reference" || source === "whatsapp_ads" || source === "normal") return source
  if (isSocialFollowUpLead(lead) || source === "social_media" || source === "social") return "social_media"
  return "calling_data"
}

export function callingLeadSourceLabel(lead: FollowUpLeadLike | null | undefined) {
  const key = callingLeadSourceKey(lead)
  if (key === "social_media") return "Social Media"
  if (key === "normal") return "Normal lead"
  if (key === "calling_data") return "Calling data"
  return customLeadSourceLabel(key) || "Calling data"
}

export function isSocialFollowUpLead(lead: FollowUpLeadLike | null | undefined) {
  if (!lead) return false
  if (lead.social === true) return true
  const source = String(lead.leadSource || "")
    .trim()
    .toLowerCase()
  if (source === "social_media" || source === "social") return true
  return isSocialMediaCallingLead(lead)
}

export type CachedNewLead = {
  id: string
  name: string
  mobile: string
  social: boolean
  leadSource?: string
  campaignName?: string
}

const CALLING_ALERT_CLAIM_KEY = "chairbordCallingAlertClaim"
export const CALLING_NEW_LEAD_SEEN_KEY = "chairbordCallingNewLeadsSeen"
export const CALLING_NEW_LEAD_PRIMED_KEY = "chairbordCallingNewLeadsPrimed"

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function readLeadRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
  }
  const row = asRecord(value)
  if (!row) return []
  for (const key of ["items", "rows", "data"]) {
    if (Array.isArray(row[key])) return readLeadRows(row[key])
  }
  return []
}

function isOpenNewCallingLead(row: Record<string, unknown>) {
  const status = String(row.status || "")
    .trim()
    .toLowerCase()
  if (["completed", "closed", "done", "complete"].includes(status)) return false
  const action = String(row.action || "")
    .trim()
    .toLowerCase()
  // A follow-up stays a follow-up, including when it is already due. It is not a new lead.
  if (status === "rescheduled" || action === "follow_up" || action === "rescheduled") return false
  const nextFollowUpAt = String(row.nextFollowUpAt || row.next_follow_up_at || "").trim()
  if (nextFollowUpAt && Number.isFinite(new Date(nextFollowUpAt).getTime())) return false
  return true
}

export function extractOpenNewCallingLeads(payload: unknown): CachedNewLead[] {
  const root = asRecord(payload) || {}
  const data = asRecord(root.data) || root
  const rows: Record<string, unknown>[] = []
  for (const single of [data.lead, data.currentLead, data.activeLead, data.nextLead, root.lead, root.currentLead, root.activeLead, root.nextLead]) {
    const rec = asRecord(single)
    if (rec) rows.push(rec)
  }
  for (const list of [
    data.leads,
    data.queue,
    data.pendingLeads,
    data.assignedLeads,
    data.currentQueue,
    root.leads,
    root.queue,
    root.pendingLeads,
    root.assignedLeads,
    root.currentQueue,
  ]) {
    rows.push(...readLeadRows(list))
  }

  const out: CachedNewLead[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    const id = String(row.id || row._id || row.leadId || row.lead_id || "").trim()
    if (!id || seen.has(id) || !isOpenNewCallingLead(row)) continue
    seen.add(id)
    out.push({
      id,
      name: String(row.name || row.customerName || row.customer_name || "Lead").trim() || "Lead",
      mobile: String(row.mobile || row.phone || "").trim(),
      social: isSocialFollowUpLead(row as FollowUpLeadLike),
      leadSource: String(row.leadSource || row.lead_source || "").trim() || undefined,
      campaignName: String(row.campaignName || row.campaign_name || "").trim() || undefined,
    })
  }
  return out
}

function readSeenNewCallingLeadIds(): Record<string, true> {
  return readJson<Record<string, true>>(CALLING_NEW_LEAD_SEEN_KEY, {})
}

export function markNewCallingLeadsSeen(ids: Array<string | null | undefined>) {
  const map = readSeenNewCallingLeadIds()
  let changed = false
  for (const raw of ids) {
    const id = String(raw || "").trim()
    if (!id || map[id]) continue
    map[id] = true
    changed = true
  }
  if (changed) writeJson(CALLING_NEW_LEAD_SEEN_KEY, map)
}

/** First visit marks leads already on the queue, so only a later new lead notifies. */
export function primeNewCallingLeadAlerts(ids: Array<string | null | undefined>) {
  if (typeof window === "undefined") return false
  try {
    if (localStorage.getItem(CALLING_NEW_LEAD_PRIMED_KEY) === "1") return false
    markNewCallingLeadsSeen(ids)
    localStorage.setItem(CALLING_NEW_LEAD_PRIMED_KEY, "1")
    return true
  } catch {
    return false
  }
}

export function claimNewCallingLeadAnnouncement(leadId: string) {
  const id = String(leadId || "").trim()
  if (!id) return false
  const seen = readSeenNewCallingLeadIds()
  if (seen[id]) return false
  markNewCallingLeadsSeen([id])
  return true
}

export function claimCallingAlertAnnouncement(key: string) {
  const id = String(key || "").trim()
  if (!id || typeof window === "undefined") return true
  if (id.startsWith("new:")) return claimNewCallingLeadAnnouncement(id.slice(4))
  try {
    const raw = sessionStorage.getItem(CALLING_ALERT_CLAIM_KEY)
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {}
    const previous = Number(map[id] || 0)
    if (previous && Date.now() - previous < 10 * 60 * 1000) return false
    map[id] = Date.now()
    sessionStorage.setItem(CALLING_ALERT_CLAIM_KEY, JSON.stringify(map))
    return true
  } catch {
    return true
  }
}

/** Saving a follow-up inside the 10-minute window does not send the reminder again. */
export function suppressImmediateFollowUpReminder(lead: FollowUpLeadLike) {
  const at = new Date(String(lead.nextFollowUpAt || "")).getTime()
  if (!Number.isFinite(at)) return
  if (at - Date.now() > FOLLOW_UP_REMINDER_MINUTES * 60 * 1000) return
  markFollowUpReminderSent(followUpReminderKey(lead, "soon"))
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

export function formatFollowUpClock(iso?: string) {
  if (!iso) return ""
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return ""
  return when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

export function callingAlertCopy(opts: {
  followUp?: boolean
  social?: boolean
  name?: string
  nextFollowUpAt?: string
}) {
  const name = String(opts.name || "").trim() || "Customer"
  if (opts.followUp) {
    const time = formatFollowUpClock(opts.nextFollowUpAt)
    const label = opts.social ? "social media follow-up" : "follow-up"
    return {
      title: opts.social ? "Follow-up social media" : "Follow-up",
      body: time ? `${name} · ${label} at ${time}` : `${name} · ${label}`,
    }
  }
  if (opts.social) {
    return {
      title: "New lead social media",
      body: `${name} · new lead social media`,
    }
  }
  return {
    title: "New lead received",
    body: `${name} · new lead received`,
  }
}

export function callingAlertVoiceText(opts: { followUp?: boolean; social?: boolean }) {
  if (opts.followUp && opts.social) return "Follow up social media"
  if (opts.followUp) return "Follow up"
  if (opts.social) return "New lead social media"
  return "New lead received"
}

export function followUpReminderMessage(lead: CachedFollowUp, kind: "soon" | "due") {
  const time = formatFollowUpClock(lead.nextFollowUpAt)
  const prefix = kind === "soon" ? `Follow-up in ${FOLLOW_UP_REMINDER_MINUTES} min` : "Follow-up"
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

const FEMALE_VOICE_HINTS = [
  "veena",
  "samantha",
  "kathy",
  "karen",
  "tessa",
  "moira",
  "flo (english",
  "sandy (english",
  "shelley (english",
  "female",
  "woman",
]

const MALE_OR_NOVELTY_VOICE =
  /rishi|daniel|fred|albert|ralph|grandpa|eddy|reed|rocko|junior|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|\bmale\b|\bman\b/i

function pickFemaleCallingVoice() {
  if (typeof window === "undefined" || !window.speechSynthesis) return null
  const voices = window.speechSynthesis.getVoices()
  const english = voices.filter(
    (voice) => /^en([-_]|$)/i.test(voice.lang) && !MALE_OR_NOVELTY_VOICE.test(voice.name),
  )
  for (const hint of FEMALE_VOICE_HINTS) {
    const match = english.find((voice) => voice.name.toLowerCase().includes(hint))
    if (match) return match
  }
  return null
}

function rememberCallingVoice(voice: SpeechSynthesisVoice | null) {
  if (typeof window === "undefined") return
  try {
    ;(window as Window & { __callingAlertVoiceName?: string }).__callingAlertVoiceName = voice?.name || ""
  } catch {
    // ignore
  }
}

export function unlockFollowUpAlertSound() {
  const ctx = getFollowUpAudioContext()
  if (ctx?.state === "suspended") void ctx.resume()
  if (typeof window !== "undefined" && window.speechSynthesis) {
    try {
      const remember = () => rememberCallingVoice(pickFemaleCallingVoice())
      window.speechSynthesis.getVoices()
      remember()
      if (!pickFemaleCallingVoice()) {
        window.speechSynthesis.addEventListener("voiceschanged", remember, { once: true })
      }
    } catch {
      // Speech may be unavailable.
    }
  }
}

function speakCallingAlertNow(text: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  const voice = pickFemaleCallingVoice()
  if (voice) {
    utterance.voice = voice
    utterance.lang = voice.lang || "en-US"
  } else {
    utterance.lang = "en-US"
  }
  utterance.rate = 0.95
  utterance.pitch = 1
  utterance.volume = 1
  window.speechSynthesis.speak(utterance)
  rememberCallingVoice(voice)
  ;(window as Window & { __callingAlertVoice?: string }).__callingAlertVoice = text
}

export function speakCallingAlert(opts: { followUp?: boolean; social?: boolean }) {
  if (typeof window === "undefined" || !window.speechSynthesis) return
  const text = callingAlertVoiceText(opts)
  try {
    if (window.speechSynthesis.getVoices().length > 0) {
      speakCallingAlertNow(text)
      return
    }
    let spoken = false
    const speakWhenReady = () => {
      if (spoken) return
      spoken = true
      window.speechSynthesis.removeEventListener("voiceschanged", speakWhenReady)
      speakCallingAlertNow(text)
    }
    window.speechSynthesis.addEventListener("voiceschanged", speakWhenReady)
    window.setTimeout(speakWhenReady, 700)
  } catch {
    // Browser may block speech until a click.
  }
}

export function announceCallingAlert(opts: { followUp?: boolean; social?: boolean }) {
  unlockFollowUpAlertSound()
  playFollowUpAlertSound()
  if (typeof window === "undefined") return
  window.setTimeout(() => speakCallingAlert(opts), 420)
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
