import type { ProductSelection } from "@/lib/quotation-context"

/** Shown on proposal PDF and DCR pricing catalog when a PDF panel range is selected. */
export const QUOTATION_AS_PER_THE_SET_LABEL = "As per the set"

export function isAsPerTheSetLabel(value?: string | null): boolean {
  const v = String(value ?? "").trim().toLowerCase()
  return v === QUOTATION_AS_PER_THE_SET_LABEL.toLowerCase() || v === "as per set"
}

/** Panel row is complete when brand/size are set and qty, PDF range, or package-set label applies. */
export function isPanelRowComplete(
  brand: string,
  size: string,
  quantity: number,
  rangeKey?: string,
): boolean {
  if (!brand?.trim() || !size?.trim()) return false
  if (rangeKey?.trim()) return true
  if (isAsPerTheSetLabel(size)) return true
  return quantity > 0
}

export function isInverterInfoComplete(inverterBrand?: string, inverterSize?: string): boolean {
  if (isAsPerTheSetLabel(inverterBrand) || isAsPerTheSetLabel(inverterSize)) return true
  return Boolean(inverterBrand?.trim() && inverterSize?.trim())
}

/** Extra combined inverter labels appended after catalog brands in the dropdown. */
export const QUOTATION_EXTRA_INVERTER_BRAND_OPTIONS = ["Vsole/Xwatt", "Crompton"] as const

/** Map retired Saatvik labels to the current combined brand for display. */
export function normalizeInverterBrandForDisplay(brand?: string): string {
  const trimmed = (brand || "").trim()
  if (!trimmed) return ""
  const lower = trimmed.toLowerCase()
  if (lower === "saatvik" || lower === "vsole/xwatt/saatvik") return "Vsole/Xwatt"
  return trimmed
}

/** @deprecated use buildInverterBrandDropdownOptions */
export const QUOTATION_INVERTER_BRAND_OPTIONS = QUOTATION_EXTRA_INVERTER_BRAND_OPTIONS

/** Catalog brands (Goodwe, Vsole, Xwatt, …) plus combined PDF options at the end. */
export function buildInverterBrandDropdownOptions(catalogBrands?: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  for (const brand of catalogBrands ?? []) {
    const trimmed = brand?.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
  }

  for (const extra of QUOTATION_EXTRA_INVERTER_BRAND_OPTIONS) {
    const key = extra.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(extra)
  }

  return result
}

/** Extra structure type always offered in the quotation form (catalog may only list GI). */
export const QUOTATION_EXTRA_STRUCTURE_TYPE_OPTIONS = ["Mono Rail", "HDGI Structure"] as const

export function isMonoRealStructureType(type?: string | null): boolean {
  return /mono\s*(real|rail)/i.test(String(type || "").trim())
}

/** Hot-dip galvanized mount (HDGI) — distinct from GI; PDF uses Leg-72*72 without kW. */
export function isHdgiStructureType(type?: string | null): boolean {
  return /\bhdgi\b|hot\s*dip/i.test(String(type || "").trim())
}

/** Hot-dip or GI mount package (shared Leg-72*72 PDF lines). */
export function isHdgiOrGiStructureType(type?: string | null): boolean {
  const t = String(type || "").trim()
  if (!t) return false
  if (isMonoRealStructureType(t)) return false
  return isHdgiStructureType(t) || /\bgi\s*structure\b|^gi$/i.test(t)
}

/** User-picked types that must not be overwritten by GI package presets. */
export function isUserPinnedStructureType(type?: string | null): boolean {
  return isHdgiStructureType(type) || isMonoRealStructureType(type)
}

/** Canonical label for persist / dropdown (HDGI + Mono aliases). */
export function normalizeStructureTypeForPersist(type?: string | null): string {
  const t = String(type || "").trim()
  if (!t) return ""
  if (isMonoRealStructureType(t)) return "Mono Rail"
  if (isHdgiStructureType(t)) return "HDGI Structure"
  return t
}

/** Section size like 72*72 / 60x40 — not a system kW rating. */
export function isDimensionalStructureSize(size?: string | null): boolean {
  return /\d+\s*[x×*]\s*\d+/i.test(String(size || "").trim())
}

function stripKwSuffixFromStructureSize(size: string): string {
  return size.replace(/\s*kW\s*$/i, "").trim()
}

/** Removed from Structure Type dropdown (catalog may still return them until BE cleans up). */
const REMOVED_STRUCTURE_TYPE_KEYS = new Set([
  "ms structure",
  "ms",
  "aluminum structure",
  "aluminium structure",
  "aluminum",
  "aluminium",
])

function isRemovedStructureType(type: string): boolean {
  return REMOVED_STRUCTURE_TYPE_KEYS.has(type.trim().toLowerCase())
}

function structureTypeDropdownKey(type: string): string {
  if (isMonoRealStructureType(type)) return "mono-rail"
  if (isHdgiStructureType(type)) return "hdgi-structure"
  return type.trim().toLowerCase()
}

function structureTypeDropdownLabel(type: string): string {
  return normalizeStructureTypeForPersist(type) || type.trim()
}

export function buildStructureTypeDropdownOptions(
  catalogTypes?: string[],
  currentType?: string | null,
): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  const push = (raw: string) => {
    const trimmed = raw?.trim()
    if (!trimmed || isRemovedStructureType(trimmed)) return
    const key = structureTypeDropdownKey(trimmed)
    if (seen.has(key)) return
    seen.add(key)
    result.push(structureTypeDropdownLabel(trimmed))
  }

  for (const type of catalogTypes ?? []) push(type)
  for (const extra of QUOTATION_EXTRA_STRUCTURE_TYPE_OPTIONS) push(extra)
  // Always keep the saved/current value selectable (avoids Radix reset → GI).
  if (currentType) push(currentType)

  // Prefer GI, HDGI, Mono order when all present.
  const rank = (t: string) => {
    const k = structureTypeDropdownKey(t)
    if (k === "gi structure") return 0
    if (k === "hdgi-structure") return 1
    if (k === "mono-rail") return 2
    return 9
  }
  return result.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

/** Combined meter label for quotation form dropdown and PDF. */
export const QUOTATION_COMBINED_METER_BRAND = "L&T/HPL/Genus/Secure"

/** Catalog meter brands plus combined option at the end (and current saved value). */
export function buildMeterBrandDropdownOptions(
  catalogBrands?: string[],
  currentBrand?: string | null,
): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  const push = (raw?: string | null) => {
    const trimmed = String(raw || "").trim()
    if (!trimmed) return
    const key = trimmed.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    result.push(trimmed)
  }

  for (const brand of catalogBrands ?? []) push(brand)
  push(currentBrand)
  push(QUOTATION_COMBINED_METER_BRAND)

  return result
}

export type PdfPanelRangeKey =
  | "waaree_540_560_bifacial"
  | "waaree_580_700_bifacial_topcon"
  | "waaree_580_620"
  | "adani_540_580_bifacial"
  | "adani_610_625_bifacial_topcon"
  | "adani_600_630"
  | "premier_600_625_bifacial_topcon"
  | "premier_energy_600_610"
  | "premier_energy_540_560_bifacial"
  | "ina_500_600_bifacial"
  | "tata_530_570"
  | "renewsys_540_580"
  | "renewsys_600_630_bifacial_topcon"
  | "renew_energy_600_630"

/** Fixed panel watt range for Tata DCR package sets (Jun 2026 sheet). */
export const TATA_DCR_PANEL_RANGE_KEY: PdfPanelRangeKey = "tata_530_570"

/** INA DCR package — 500W–600W bifacial range on proposal PDF. */
export const INA_DCR_PANEL_RANGE_KEY: PdfPanelRangeKey = "ina_500_600_bifacial"

/** 80kW Non-DCR Vsole/Xwatt commercial set — panel ranges on PDF. */
export const NON_DCR_80KW_PANEL_RANGE_BY_BRAND: Record<string, PdfPanelRangeKey> = {
  renewenergy: "renew_energy_600_630",
  waaree: "waaree_580_620",
  adani: "adani_600_630",
}

/** PDF panel range for 80kW Non-DCR packages (Renew Energy / Waaree / Adani). */
export function defaultPdfPanelRangeKeyForNonDcr80KwPackage(
  panelBrand?: string,
): PdfPanelRangeKey | null {
  const key = normalizePanelBrandKey(panelBrand)
  return NON_DCR_80KW_PANEL_RANGE_BY_BRAND[key] ?? null
}

/** Default PDF panel range when a DCR browse package column is selected. */
export function defaultPdfPanelRangeKeyForDcrPricingType(panelType: string): PdfPanelRangeKey | null {
  const normalized = panelType.trim().toLowerCase()
  // Optional brands (INA / Waaree Topcon / Adani / Premier): leave unchecked — PDF uses entered W × qty
  // (e.g. 620W) until the dealer ticks a range checkbox (500–600W or 580W N-Type Topcon).
  if (normalized === "ina") return null
  if (normalized === "tata") return TATA_DCR_PANEL_RANGE_KEY
  if (normalized.includes("crompton")) return "premier_energy_600_610"
  if (normalized === "waaree topcon") return null
  return null
}

/** Crompton set PDF range: 550W uses 540–560 bifacial; 600–610 uses Topcon bifacial. */
export function cromptonPdfPanelRangeKeyForPanelSize(panelSize?: string): PdfPanelRangeKey {
  const watts = Number.parseInt(String(panelSize || "").replace(/[^\d]/g, ""), 10)
  if (Number.isFinite(watts) && watts > 0 && watts <= 560) return "premier_energy_540_560_bifacial"
  return "premier_energy_600_610"
}

export function isTopconPdfPanelRangeKey(key?: string | null): boolean {
  const normalized = String(key ?? "").toLowerCase()
  return (
    normalized.includes("topcon") ||
    normalized === "premier_energy_600_610" ||
    normalized === "ina_500_600_bifacial" ||
    // Waaree 580–620 PDF range is N-Type Bifacial Topcon (key has no "topcon" suffix).
    normalized === "waaree_580_620" ||
    // Legacy key before rename to waaree_580_620
    normalized === "waaree_580_630"
  )
}

/** True when stored PDF range keys indicate a TOPCon package (Adani Topcon, Premier, Waaree 580+, etc.). */
export function usesTopconPanelPackage(products: ProductSelection | null | undefined): boolean {
  if (!products) return false
  const source = products as PdfDisplaySource
  return (
    isTopconPdfPanelRangeKey(resolvePdfPanelRangeKey(source, "primary")) ||
    isTopconPdfPanelRangeKey(resolvePdfPanelRangeKey(source, "dcr")) ||
    isTopconPdfPanelRangeKey(resolvePdfPanelRangeKey(source, "nonDcr"))
  )
}

export type PanelPdfRangeOption = {
  key: PdfPanelRangeKey
  label: string
  pdfSpecification: string
}

const PANEL_RANGE_CATALOG: PanelPdfRangeOption[] = [
  {
    key: "waaree_540_560_bifacial",
    label: "540-560W Bifacial",
    pdfSpecification: "540-560W Bifacial",
  },
  {
    key: "waaree_580_700_bifacial_topcon",
    label: "580-700W N-Type Bifacial Topcon",
    pdfSpecification: "580-700W N-Type Bifacial Topcon",
  },
  {
    key: "waaree_580_620",
    label: "580W - 620W N-Type Bifacial Topcon",
    pdfSpecification: "580W - 620W N-Type Bifacial Topcon",
  },
  {
    key: "adani_540_580_bifacial",
    label: "540-580W Bifacial",
    pdfSpecification: "540-580W Bifacial",
  },
  {
    key: "adani_610_625_bifacial_topcon",
    label: "610-625W N-Type Bifacial Topcon",
    pdfSpecification: "610-625W N-Type Bifacial Topcon",
  },
  {
    key: "adani_600_630",
    label: "600W - 630W",
    pdfSpecification: "600W - 630W",
  },
  {
    key: "premier_600_625_bifacial_topcon",
    label: "600-625W N-Type Bifacial Topcon",
    pdfSpecification: "600-625W N-Type Bifacial Topcon",
  },
  {
    key: "premier_energy_600_610",
    label: "600W - 610W N-Type Topcon Bifacial",
    pdfSpecification: "600W - 610W N-Type Topcon Bifacial",
  },
  {
    key: "premier_energy_540_560_bifacial",
    label: "540-560W Bifacial",
    pdfSpecification: "540-560W Bifacial",
  },
  {
    key: "ina_500_600_bifacial",
    label: "500-600W N-Type Topcon Bifacial",
    pdfSpecification: "500W - 600W N-Type Topcon Bifacial",
  },
  {
    key: "tata_530_570",
    label: "530W - 570W",
    pdfSpecification: "530W - 570W",
  },
  {
    key: "renewsys_540_580",
    label: "540-580W",
    pdfSpecification: "540-580W",
  },
  {
    key: "renewsys_600_630_bifacial_topcon",
    label: "600-630W N-Type Bifacial Topcon",
    pdfSpecification: "600-630W N-Type Bifacial Topcon",
  },
  {
    key: "renew_energy_600_630",
    label: "600W - 630W",
    pdfSpecification: "600W - 630W",
  },
]

const PANEL_RANGE_BY_BRAND: Record<string, PdfPanelRangeKey[]> = {
  waaree: ["waaree_540_560_bifacial", "waaree_580_700_bifacial_topcon", "waaree_580_620"],
  adani: ["adani_540_580_bifacial", "adani_610_625_bifacial_topcon", "adani_600_630"],
  premierenergies: ["premier_600_625_bifacial_topcon", "premier_energy_600_610", "premier_energy_540_560_bifacial"],
  premier: ["premier_600_625_bifacial_topcon", "premier_energy_600_610", "premier_energy_540_560_bifacial"],
  premierenergy: ["premier_energy_600_610", "premier_energy_540_560_bifacial", "premier_600_625_bifacial_topcon"],
  ina: ["ina_500_600_bifacial"],
  tata: [TATA_DCR_PANEL_RANGE_KEY],
  // Optional on PDF — do not auto-select; exact entered size (e.g. 545W) until user checks a range.
  renewsys: ["renewsys_540_580", "renewsys_600_630_bifacial_topcon", "renew_energy_600_630"],
  renewenergy: ["renew_energy_600_630", "renewsys_600_630_bifacial_topcon", "renewsys_540_580"],
}

function normalizePanelBrandKey(brand?: string): string {
  return String(brand || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
}

export function getPanelPdfRangeOptionsForBrand(panelBrand?: string): PanelPdfRangeOption[] {
  const keys = PANEL_RANGE_BY_BRAND[normalizePanelBrandKey(panelBrand)] || []
  return PANEL_RANGE_CATALOG.filter((option) => keys.includes(option.key))
}

/** Brands whose PDF range is optional (checkbox) — never invent a range without an explicit check. */
export function isOptionalPdfPanelRangeBrand(panelBrand?: string, panelType?: string): boolean {
  const brandKey = normalizePanelBrandKey(panelBrand)
  const typeKey = normalizePanelBrandKey(panelType)
  if (typeKey === "ina" || brandKey === "ina") return true
  return (
    brandKey === "renewsys" ||
    brandKey === "renewenergy" ||
    brandKey === "waaree" ||
    brandKey === "adani" ||
    brandKey === "premier" ||
    brandKey === "premierenergies" ||
    brandKey === "premierenergy"
  )
}

function isExplicitlyCheckedPdfRange(products: PdfDisplaySource): boolean {
  const useRange = products.pdfUsePanelSizeRange ?? products.pdf_use_panel_size_range
  return useRange === true || useRange === "true" || useRange === 1
}

/**
 * INA / Waaree / Adani / etc.: clear stale range keys unless the dealer checked the box.
 * Stops "500W - 600W" on PDF and re-checked checkbox after save when they entered 620W unchecked.
 */
export function stripOptionalPdfRangeUnlessChecked(products: ProductSelection): ProductSelection {
  const next = { ...products } as ProductSelection & Record<string, unknown>
  const brand = String(next.panelBrand || next.dcrPanelBrand || next.panel_brand || "")
  const panelType = String(next.panelType || next.panel_type || "")
  if (!isOptionalPdfPanelRangeBrand(brand, panelType)) return products

  if (isExplicitlyCheckedPdfRange(next)) {
    const key = String(next.pdfPanelRangeKey || next.pdf_panel_range_key || "").trim()
    if (!key) {
      next.pdfUsePanelSizeRange = false
      next.pdf_use_panel_size_range = false
    }
    return next as ProductSelection
  }

  next.pdfPanelRangeKey = ""
  next.pdfDcrPanelRangeKey = ""
  next.pdfNonDcrPanelRangeKey =
    isOptionalPdfPanelRangeBrand(String(next.nonDcrPanelBrand || ""))
      ? ""
      : next.pdfNonDcrPanelRangeKey
  next.pdfUsePanelSizeRange = false
  next.pdf_panel_range_key = null
  next.pdf_dcr_panel_range_key = null
  if (isOptionalPdfPanelRangeBrand(String(next.nonDcrPanelBrand || ""))) {
    next.pdf_non_dcr_panel_range_key = null
  }
  next.pdf_use_panel_size_range = false
  return next as ProductSelection
}

/** Default PDF range checkbox when a panel brand is chosen (Tata package sets, etc.). */
export function defaultPdfPanelRangeKeyForPanelBrand(panelBrand?: string): PdfPanelRangeKey | "" {
  const brandKey = normalizePanelBrandKey(panelBrand)
  // Optional ranges (INA / Waaree / Adani / Premier / RenewSys): leave unchecked so the entered
  // panel size (e.g. 620W) and quantity drive PDF text + system kW until a range is chosen.
  if (isOptionalPdfPanelRangeBrand(panelBrand)) {
    return ""
  }
  const keys = PANEL_RANGE_BY_BRAND[brandKey] || []
  return keys[0] ?? ""
}

/** Pick RenewSys PDF range from entered panel watts when only the legacy boolean is set. */
export function renewsysPdfRangeKeyForPanelWatts(panelW: number): PdfPanelRangeKey {
  return panelW >= 600 ? "renewsys_600_630_bifacial_topcon" : "renewsys_540_580"
}

/** True when the PDF range key is one of the options for this panel brand. */
export function isPdfPanelRangeKeyAllowedForBrand(
  key: string | null | undefined,
  panelBrand?: string,
): boolean {
  const trimmed = String(key || "").trim()
  if (!trimmed) return false
  // Accept briefly-lived key from first RenewSys ship if anything saved it
  const normalizedKey =
    trimmed === "renewsys_600_630" ? "renewsys_600_630_bifacial_topcon" : trimmed
  const option = getPanelPdfRangeOption(normalizedKey)
  if (!option) return false
  const allowed = PANEL_RANGE_BY_BRAND[normalizePanelBrandKey(panelBrand)] || []
  return allowed.includes(option.key)
}

type PdfDisplaySource = ProductSelection & Record<string, unknown>

function brandForPdfRangeField(
  products: PdfDisplaySource,
  field: "pdfPanelRangeKey" | "pdfDcrPanelRangeKey" | "pdfNonDcrPanelRangeKey",
): string {
  if (field === "pdfDcrPanelRangeKey") {
    return String(products.dcrPanelBrand || products.panelBrand || products.panel_brand || "")
  }
  if (field === "pdfNonDcrPanelRangeKey") {
    return String(products.nonDcrPanelBrand || products.non_dcr_panel_brand || "")
  }
  return String(products.panelBrand || products.dcrPanelBrand || products.panel_brand || "")
}

/** Drop range keys that do not belong to the current brand (e.g. Adani Topcon left on RenewSys). */
export function sanitizePdfPanelRangesForBrands(products: ProductSelection): ProductSelection {
  const next = stripOptionalPdfRangeUnlessChecked({ ...products })
  const record = next as ProductSelection & Record<string, unknown>

  const primaryBrand = brandForPdfRangeField(next as PdfDisplaySource, "pdfPanelRangeKey")
  const primaryRaw = String(next.pdfPanelRangeKey || record.pdf_panel_range_key || "").trim()
  if (primaryRaw && !isPdfPanelRangeKeyAllowedForBrand(primaryRaw, primaryBrand)) {
    next.pdfPanelRangeKey = ""
    next.pdfUsePanelSizeRange = false
    record.pdf_panel_range_key = null
    record.pdf_use_panel_size_range = false
  } else if (primaryRaw === "renewsys_600_630") {
    next.pdfPanelRangeKey = "renewsys_600_630_bifacial_topcon"
  }

  const dcrBrand = brandForPdfRangeField(next as PdfDisplaySource, "pdfDcrPanelRangeKey")
  const dcrRaw = String(next.pdfDcrPanelRangeKey || record.pdf_dcr_panel_range_key || "").trim()
  if (dcrRaw && !isPdfPanelRangeKeyAllowedForBrand(dcrRaw, dcrBrand)) {
    next.pdfDcrPanelRangeKey = ""
    record.pdf_dcr_panel_range_key = null
  } else if (dcrRaw === "renewsys_600_630") {
    next.pdfDcrPanelRangeKey = "renewsys_600_630_bifacial_topcon"
  }

  const nonDcrBrand = brandForPdfRangeField(next as PdfDisplaySource, "pdfNonDcrPanelRangeKey")
  const nonDcrRaw = String(
    next.pdfNonDcrPanelRangeKey || record.pdf_non_dcr_panel_range_key || "",
  ).trim()
  if (nonDcrRaw && !isPdfPanelRangeKeyAllowedForBrand(nonDcrRaw, nonDcrBrand)) {
    next.pdfNonDcrPanelRangeKey = ""
    record.pdf_non_dcr_panel_range_key = null
  } else if (nonDcrRaw === "renewsys_600_630") {
    next.pdfNonDcrPanelRangeKey = "renewsys_600_630_bifacial_topcon"
  }

  return next
}

/**
 * Backfill empty PDF range keys only for brands that require a package range (e.g. Tata).
 * INA / Waaree / Adani stay empty until the dealer checks a range — so entered W (620W) shows on PDF.
 */
export function applyDefaultPdfPanelRanges(products: ProductSelection): ProductSelection {
  const next = sanitizePdfPanelRangesForBrands({ ...products })
  const record = next as ProductSelection & Record<string, unknown>
  const panelType = String(next.panelType || record.panel_type || "").trim().toLowerCase()

  // Drop stale non-INA keys left on an INA quotation — do not re-force 500–600W.
  const existingPrimary = String(next.pdfPanelRangeKey || record.pdf_panel_range_key || "").trim()
  if (panelType === "ina" && existingPrimary && !existingPrimary.startsWith("ina_")) {
    next.pdfPanelRangeKey = ""
    next.pdfUsePanelSizeRange = false
    record.pdf_panel_range_key = null
    record.pdf_use_panel_size_range = false
  }

  const brandForPrimaryRange =
    panelType === "ina" ? "INA" : next.panelBrand || next.dcrPanelBrand || ""
  const primaryDefault = defaultPdfPanelRangeKeyForPanelBrand(brandForPrimaryRange)
  const primaryAfterSanitize = String(next.pdfPanelRangeKey || record.pdf_panel_range_key || "").trim()
  if (primaryDefault && !primaryAfterSanitize) {
    next.pdfPanelRangeKey = primaryDefault
    next.pdfUsePanelSizeRange = true
  }

  const existingDcr = String(next.pdfDcrPanelRangeKey || record.pdf_dcr_panel_range_key || "").trim()
  if (panelType === "ina" && existingDcr && !existingDcr.startsWith("ina_")) {
    next.pdfDcrPanelRangeKey = ""
    record.pdf_dcr_panel_range_key = null
  }

  const dcrBrandForRange =
    panelType === "ina" ? "INA" : next.dcrPanelBrand || next.panelBrand || ""
  const dcrDefault = defaultPdfPanelRangeKeyForPanelBrand(dcrBrandForRange)
  const dcrAfterSanitize = String(next.pdfDcrPanelRangeKey || record.pdf_dcr_panel_range_key || "").trim()
  if (dcrDefault && !dcrAfterSanitize) {
    next.pdfDcrPanelRangeKey = dcrDefault
  }

  const nonDcrDefault = defaultPdfPanelRangeKeyForPanelBrand(next.nonDcrPanelBrand)
  const existingNonDcr = String(
    next.pdfNonDcrPanelRangeKey || record.pdf_non_dcr_panel_range_key || "",
  ).trim()
  if (nonDcrDefault && !existingNonDcr) {
    next.pdfNonDcrPanelRangeKey = nonDcrDefault
  }

  return next
}

export function getPanelPdfRangeOption(key?: string | null): PanelPdfRangeOption | null {
  if (!key) return null
  return PANEL_RANGE_CATALOG.find((option) => option.key === key) ?? null
}

export function getPanelPdfRangeLabel(key?: string | null): string | null {
  return getPanelPdfRangeOption(key)?.pdfSpecification ?? null
}

function pickPdfPanelRangeKey(
  products: PdfDisplaySource,
  field: "pdfPanelRangeKey" | "pdfDcrPanelRangeKey" | "pdfNonDcrPanelRangeKey",
  snakeField: string,
): PdfPanelRangeKey | null {
  const brand = brandForPdfRangeField(products, field)
  const panelType = String(products.panelType || products.panel_type || "")

  // Optional brands (INA, Waaree, …): range on PDF only when checkbox is explicitly checked.
  if (field === "pdfPanelRangeKey" && isOptionalPdfPanelRangeBrand(brand, panelType)) {
    if (!isExplicitlyCheckedPdfRange(products)) return null
  }
  if (field === "pdfPanelRangeKey") {
    const useRange = products.pdfUsePanelSizeRange ?? products.pdf_use_panel_size_range
    if (useRange === false || useRange === "false" || useRange === 0) {
      return null
    }
  }

  const hasCamel = Object.prototype.hasOwnProperty.call(products, field)
  const hasSnake = Object.prototype.hasOwnProperty.call(products, snakeField)
  let raw = products[field] ?? products[snakeField]
  if (typeof raw === "string" && raw.trim() === "renewsys_600_630") {
    raw = "renewsys_600_630_bifacial_topcon"
  }
  // Legacy Waaree range key → current 580–620 N-Type Topcon key
  if (typeof raw === "string" && raw.trim() === "waaree_580_630") {
    raw = "waaree_580_620"
  }

  if (hasCamel || hasSnake) {
    if (raw === null || raw === undefined || (typeof raw === "string" && !raw.trim())) {
      return null
    }
    if (typeof raw === "string" && raw.trim()) {
      const option = getPanelPdfRangeOption(raw.trim())
      if (!option) return null
      // Stale Adani/Waaree keys left on RenewSys (etc.) must not drive PDF/details.
      if (!isPdfPanelRangeKeyAllowedForBrand(option.key, brand)) return null
      return option.key
    }
  }

  // Legacy boolean alone must never invent a range (INA 500–600W / Waaree 580W Topcon, etc.).
  // Only an explicit pdfPanelRangeKey checkbox selection drives the PDF.
  return null
}

export function resolvePdfPanelRangeKey(
  products: PdfDisplaySource,
  scope: "primary" | "dcr" | "nonDcr" = "primary",
): PdfPanelRangeKey | null {
  if (scope === "dcr") {
    return pickPdfPanelRangeKey(products, "pdfDcrPanelRangeKey", "pdf_dcr_panel_range_key")
  }
  if (scope === "nonDcr") {
    return pickPdfPanelRangeKey(products, "pdfNonDcrPanelRangeKey", "pdf_non_dcr_panel_range_key")
  }
  return pickPdfPanelRangeKey(products, "pdfPanelRangeKey", "pdf_panel_range_key")
}

export function shouldHidePanelQuantityOnPdf(
  products: PdfDisplaySource,
  scope: "primary" | "dcr" | "nonDcr" = "primary",
): boolean {
  return resolvePdfPanelRangeKey(products, scope) != null
}

export function isPdfCommercialSet(products: PdfDisplaySource | null | undefined): boolean {
  if (!products) return false
  const raw = products as Record<string, unknown>
  if (
    products.pdfCommercialSet === true ||
    raw.pdf_commercial_set === true ||
    raw.isCommercial === true
  ) {
    return true
  }
  const text = String(products.pdfCommercialSet ?? raw.pdf_commercial_set ?? raw.isCommercial ?? "")
    .trim()
    .toLowerCase()
  return text === "true" || text === "1"
}

export function readPdfDisplayFlags(products: PdfDisplaySource) {
  const primaryRange = resolvePdfPanelRangeKey(products, "primary")
  const dcrRange = resolvePdfPanelRangeKey(products, "dcr")
  const nonDcrRange = resolvePdfPanelRangeKey(products, "nonDcr")
  return {
    pdfPanelRangeKey: primaryRange,
    pdfDcrPanelRangeKey: dcrRange,
    pdfNonDcrPanelRangeKey: nonDcrRange,
    pdfCommercialSet: isPdfCommercialSet(products),
    /** @deprecated use pdfPanelRangeKey */
    usePanelSizeRange: primaryRange != null,
    /** @deprecated inverter brand comes from dropdown */
    useInverterBrandOptions: false,
  }
}

export function formatPanelSizeForPdf(
  panelSize: string | undefined,
  rangeKey?: PdfPanelRangeKey | null,
): string {
  if (rangeKey) {
    return getPanelPdfRangeLabel(rangeKey) ?? QUOTATION_AS_PER_THE_SET_LABEL
  }
  if (isAsPerTheSetLabel(panelSize)) return QUOTATION_AS_PER_THE_SET_LABEL
  if (!panelSize?.trim()) return ""
  return panelSize.trim()
}

/** When a PDF range is selected, hide panel count on PDF. */
export function formatPanelSizeWithQuantityForPdf(
  panelSize: string | undefined,
  quantity: number | undefined,
  rangeKey?: PdfPanelRangeKey | null,
): string {
  const size = formatPanelSizeForPdf(panelSize, rangeKey)
  if (!size) return ""
  const showQty = !rangeKey && quantity != null && Number(quantity) > 0
  return showQty ? `${size} × ${quantity}` : size
}

export function formatPanelBrandLineForPdf(
  brand: string | undefined,
  panelSize: string | undefined,
  quantity: number | undefined,
  rangeKey?: PdfPanelRangeKey | null,
): string {
  const brandPart = (brand || "").trim()
  const sizeQty = formatPanelSizeWithQuantityForPdf(panelSize, quantity, rangeKey)
  const parts: string[] = []
  if (brandPart) parts.push(brandPart)
  if (sizeQty) parts.push(sizeQty)
  return parts.join(" ").trim() || "N/A"
}

export function getPdfInverterLine(products: ProductSelection): string {
  if (isAsPerTheSetLabel(products.inverterSize) || isAsPerTheSetLabel(products.inverterBrand)) {
    return QUOTATION_AS_PER_THE_SET_LABEL
  }
  const segments: string[] = []
  const inverterBrand = normalizeInverterBrandForDisplay(products.inverterBrand)
  if (inverterBrand) segments.push(inverterBrand)
  if (products.inverterType?.trim()) segments.push(products.inverterType.trim())
  if (products.inverterSize?.trim()) segments.push(products.inverterSize.trim())
  return segments.join(" - ") || "N/A"
}

export function getPdfPanelSpecLine(products: ProductSelection): string {
  const rangeKey = resolvePdfPanelRangeKey(products as PdfDisplaySource, "primary")
  return formatPanelBrandLineForPdf(
    products.panelBrand,
    products.panelSize,
    products.panelQuantity,
    rangeKey,
  )
}

/** Fixed Mounting Structure specification lines on the solar proposal PDF (no kW on dimensions). */
export const MOUNTING_STRUCTURE_PDF_SPEC_LINES = [
  "Tata GI Structure & Tata GI Pipes(2mm)",
  "Leg-72*72",
  "Rafter-60*40",
  "Parlin-40*40",
] as const

export const HDGI_MOUNTING_STRUCTURE_PDF_SPEC_LINES = [
  "Tata HDGI Structure & Tata GI Pipes(2mm)",
  "Leg-72*72",
  "Rafter-60*40",
  "Parlin-40*40",
] as const

export const MONO_RAIL_MOUNTING_STRUCTURE_PDF_SPEC =
  "MMS for Tin shed as per Module Layout with Height Mono Rail\nfixing through Lords Glue over the shed/ GI Structure TATA(2mm)"

export function getMountingStructurePdfSpecification(
  products?: Pick<ProductSelection, "structureType"> | null,
): string {
  if (isMonoRealStructureType(products?.structureType)) {
    return MONO_RAIL_MOUNTING_STRUCTURE_PDF_SPEC
  }
  // HDGI (hot-dip): package is "as per the set" — do not print Leg-72*72 on the PDF.
  if (isHdgiStructureType(products?.structureType)) {
    return QUOTATION_AS_PER_THE_SET_LABEL
  }
  return MOUNTING_STRUCTURE_PDF_SPEC_LINES.join("\n")
}

export function getMountingStructurePdfBrandModel(
  products: Pick<ProductSelection, "structureType" | "structureSize">,
): string {
  const type = products.structureType?.trim()
  const size = products.structureSize?.trim()
  if (isMonoRealStructureType(type)) {
    return "As per Standard"
  }
  // HDGI: Brand/Model stays type only; kW goes in Qty (not next to dimensions).
  if (isHdgiStructureType(type)) {
    return normalizeStructureTypeForPersist(type) || "HDGI Structure"
  }
  // GI: Leg-72*72 is dimensional — never print "72*72 kW" in Brand/Model.
  if (isHdgiOrGiStructureType(type)) {
    if (size && isDimensionalStructureSize(size)) {
      return `${type} — ${stripKwSuffixFromStructureSize(size)}`
    }
    if (size && isAsPerTheSetLabel(size)) {
      return `${type} — ${QUOTATION_AS_PER_THE_SET_LABEL}`
    }
    return type || "GI Structure"
  }
  if (type && size) {
    if (isDimensionalStructureSize(size)) {
      return `${type} — ${stripKwSuffixFromStructureSize(size)}`
    }
    return `${type} — ${size}`
  }
  if (type) return type
  return `GI Structure for RCC/Tin Roof — ${size || "As Required"}`
}

export function getMountingStructurePdfQty(
  products: Pick<ProductSelection, "structureType" | "structureSize">,
): string {
  if (isMonoRealStructureType(products.structureType)) {
    return products.structureSize?.trim() || "As Required"
  }
  // HDGI: show structure capacity (e.g. 5kW) in Qty.
  if (isHdgiStructureType(products.structureType)) {
    const size = products.structureSize?.trim()
    if (!size || isAsPerTheSetLabel(size) || isDimensionalStructureSize(size)) {
      return "As Required"
    }
    return size
  }
  return "As Required"
}
