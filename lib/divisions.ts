export type DivisionAccess = "none" | "everyone" | "selected"

export const DIVISION_ACCESS_OPTIONS: { value: DivisionAccess; label: string }[] = [
  { value: "none", label: "None" },
  { value: "everyone", label: "Everyone" },
  { value: "selected", label: "Select one" },
]

export function normalizeDivisionAccess(raw: unknown): DivisionAccess {
  const key = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
  if (key === "none" || key === "no" || key === "no_access") return "none"
  if (key === "selected" || key === "select" || key === "select_one" || key === "one") return "selected"
  return "everyone"
}

export function quotationDivision(row: { officeLocation?: unknown; office_location?: unknown; division?: unknown }): string {
  return String(row.officeLocation ?? row.office_location ?? row.division ?? "")
    .trim()
    .replace(/\s+/g, " ")
}

export function quotationMatchesDivisionAccess(
  row: { officeLocation?: unknown; office_location?: unknown; division?: unknown },
  access: DivisionAccess,
  division: string,
  viewerIsAdmin: boolean,
): boolean {
  if (viewerIsAdmin || access === "everyone") return true
  if (access === "none") return false
  const wanted = division.trim().toLowerCase()
  if (!wanted) return false
  return quotationDivision(row).toLowerCase() === wanted
}
