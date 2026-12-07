/**
 * Users Admin granted a section checkbox (Metering / Installation) who have a mobile number.
 * Step OTPs (metering_step, installation_submit) are sent to one of these people (the assigned person).
 * Filled from Admin → Users; the API list (`/approval-otp/assignees?access=…`) wins when available.
 */
import { listedUserHasAccess, type UserAccessKey } from "@/lib/user-access"

export type OtpAssigneeAccess = Extract<UserAccessKey, "metering" | "installation">

const STORAGE_KEYS: Record<OtpAssigneeAccess, string> = {
  metering: "meteringAssignableDirectory",
  installation: "installationAssignableDirectory",
}

export type MeteringOtpAssignee = {
  id: string
  username: string
  name: string
  mobile: string
}
export type OtpAssignee = MeteringOtpAssignee

export function normalizeIndianMobile(raw: unknown): string {
  const digits = String(raw ?? "").replace(/\D/g, "")
  return digits.length > 10 ? digits.slice(-10) : digits
}

export function isValidAssigneeMobile(raw: unknown): boolean {
  return /^\d{10}$/.test(normalizeIndianMobile(raw))
}

function readAll(access: OtpAssigneeAccess): OtpAssignee[] {
  if (typeof window === "undefined") return []
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS[access]) || "[]")
    return Array.isArray(parsed) ? (parsed as OtpAssignee[]) : []
  } catch {
    return []
  }
}

export function toMeteringOtpAssignee(raw: Record<string, unknown>): OtpAssignee | null {
  const id = String(raw.id ?? raw.userId ?? raw._id ?? raw.username ?? "").trim()
  const username = String(raw.username ?? "").trim()
  const name =
    String(raw.name ?? raw.fullName ?? "").trim() ||
    `${String(raw.firstName ?? "").trim()} ${String(raw.lastName ?? "").trim()}`.trim() ||
    username
  const mobile = normalizeIndianMobile(raw.mobile ?? raw.phone ?? raw.mobileNumber)
  if (!id || !isValidAssigneeMobile(mobile)) return null
  return { id, username, name, mobile }
}
export const toOtpAssignee = toMeteringOtpAssignee

type AssigneeSourceUser = {
  id?: string
  username?: string
  firstName?: string
  lastName?: string
  mobile?: string
  isActive?: boolean
  role?: string
  access?: unknown
  permissions?: unknown
}

/** Active users with the given access checkbox + a valid mobile number. */
export function buildAssignees(users: AssigneeSourceUser[], access: OtpAssigneeAccess): OtpAssignee[] {
  const out: OtpAssignee[] = []
  const seen = new Set<string>()
  for (const user of users) {
    if (
      !listedUserHasAccess(
        {
          username: user.username,
          role: user.role,
          access: user.access,
          permissions: user.permissions,
          isActive: user.isActive,
        },
        access,
      )
    ) {
      continue
    }
    const assignee = toMeteringOtpAssignee(user as Record<string, unknown>)
    if (!assignee || seen.has(assignee.id)) continue
    seen.add(assignee.id)
    out.push(assignee)
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

export function saveAssigneesToDirectory(access: OtpAssigneeAccess, assignees: OtpAssignee[]) {
  if (typeof window === "undefined") return
  localStorage.setItem(STORAGE_KEYS[access], JSON.stringify(assignees))
}

export function listAssigneesFromDirectory(access: OtpAssigneeAccess): OtpAssignee[] {
  return readAll(access)
}

/** Metering shorthands (kept for existing callers). */
export const buildMeteringAssignees = (users: AssigneeSourceUser[]) => buildAssignees(users, "metering")
export const saveMeteringAssigneesToDirectory = (assignees: OtpAssignee[]) =>
  saveAssigneesToDirectory("metering", assignees)
export const listMeteringAssigneesFromDirectory = () => listAssigneesFromDirectory("metering")

/** Pick the assignee whose name matches the file's "Assigned person" text. */
export function findAssigneeByName(
  assignees: OtpAssignee[],
  assignedName?: string | null,
): OtpAssignee | undefined {
  const needle = String(assignedName || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
  if (!needle) return undefined
  return assignees.find((a) => a.name.trim().toLowerCase().replace(/\s+/g, " ") === needle)
}
