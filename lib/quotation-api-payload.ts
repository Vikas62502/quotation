import type { Customer, ProductSelection } from "@/lib/quotation-context"
import {
  DCR_AS_PER_THE_SET,
  catalogSafeAcdbDcdbLabel,
  defaultAcdbDcdbForPhase,
  panelQuantityForNominalSystemKw,
  parsePanelSizeWatts,
} from "@/lib/pricing-tables"
import {
  isAsPerTheSetLabel,
  isPdfCommercialSet,
  QUOTATION_AS_PER_THE_SET_LABEL,
  TATA_DCR_PANEL_RANGE_KEY,
  INA_DCR_PANEL_RANGE_KEY,
  applyDefaultPdfPanelRanges,
  stripOptionalPdfRangeUnlessChecked,
  cromptonPdfPanelRangeKeyForPanelSize,
} from "@/lib/quotation-pdf-display"
import { mergeQuotationProductSources } from "@/lib/merge-quotation-products"
import { applyLocalQuotationPdfFlags, writeLocalQuotationPdfFlags } from "@/lib/quotation-pdf-flags-local"
import { applyLocalQuotationEarthing, writeLocalQuotationEarthing } from "@/lib/quotation-earthing-local"

/** PDF-only flags — strip before catalog validation until backend ignores them (§X). */
export function stripPdfDisplayFlags(products: ProductSelection): ProductSelection {
  const {
    pdfPanelRangeKey: _p,
    pdfDcrPanelRangeKey: _d,
    pdfNonDcrPanelRangeKey: _n,
    pdfUsePanelSizeRange: _a,
    pdfUseInverterBrandOptions: _b,
    pdfCommercialSet: _c,
    ...rest
  } = products as ProductSelection & {
    pdf_panel_range_key?: string
    pdf_dcr_panel_range_key?: string
    pdf_non_dcr_panel_range_key?: string
    pdf_use_panel_size_range?: boolean
    pdf_use_inverter_brand_options?: boolean
    pdf_commercial_set?: boolean
    includeLithiumBattery?: boolean
    include_lithium_battery?: boolean
  }
  const stripped = { ...rest } as ProductSelection & Record<string, unknown>
  delete stripped.pdf_panel_range_key
  delete stripped.pdf_dcr_panel_range_key
  delete stripped.pdf_non_dcr_panel_range_key
  delete stripped.pdf_use_panel_size_range
  delete stripped.pdf_use_inverter_brand_options
  delete stripped.pdf_commercial_set
  return stripped as ProductSelection
}

type PdfFlagRecord = ProductSelection & Record<string, unknown>

function pdfRangeKeyValue(products: PdfFlagRecord, camel: string, snake: string): string | null {
  const raw = products[camel] ?? products[snake]
  if (raw === null || raw === undefined) return null
  const trimmed = String(raw).trim()
  return trimmed || null
}

/**
 * PDF display flags for API persist — always includes keys so unchecked boxes clear stored values.
 */
export function buildPdfDisplayFlagsPayload(products: ProductSelection): PdfFlagRecord {
  const record = products as PdfFlagRecord
  const primary = pdfRangeKeyValue(record, "pdfPanelRangeKey", "pdf_panel_range_key")
  const dcr = pdfRangeKeyValue(record, "pdfDcrPanelRangeKey", "pdf_dcr_panel_range_key")
  const nonDcr = pdfRangeKeyValue(record, "pdfNonDcrPanelRangeKey", "pdf_non_dcr_panel_range_key")
  const useLegacyRange = primary != null
  const commercial =
    record.pdfCommercialSet === true ||
    record.pdf_commercial_set === true ||
    String(record.pdfCommercialSet ?? record.pdf_commercial_set ?? "")
      .trim()
      .toLowerCase() === "true"
  const lithium =
    record.includeLithiumBattery === true ||
    record.include_lithium_battery === true ||
    String(record.includeLithiumBattery ?? record.include_lithium_battery ?? "")
      .trim()
      .toLowerCase() === "true"

  return {
    pdfPanelRangeKey: primary ?? "",
    pdfDcrPanelRangeKey: dcr ?? "",
    pdfNonDcrPanelRangeKey: nonDcr ?? "",
    pdf_panel_range_key: primary,
    pdf_dcr_panel_range_key: dcr,
    pdf_non_dcr_panel_range_key: nonDcr,
    pdfUsePanelSizeRange: useLegacyRange,
    pdf_use_panel_size_range: useLegacyRange,
    pdfUseInverterBrandOptions: false,
    pdf_use_inverter_brand_options: false,
    pdfCommercialSet: commercial,
    pdf_commercial_set: commercial,
    includeLithiumBattery: lithium,
    include_lithium_battery: lithium,
  }
}

const CATALOG_DEFAULT_INVERTER_BRAND = "Vsole/Xwatt"

export { CATALOG_DEFAULT_INVERTER_BRAND as DEFAULT_DCR_INVERTER_BRAND }

/** DCR inverter brand: Tata package-set vs all other DCR slabs. */
export function resolveDcrInverterBrandForPackage(products: ProductSelection): string {
  if (isTataDcrPackageSet(products)) return DCR_AS_PER_THE_SET
  if (String(products.systemType || "").trim().toLowerCase() === "dcr") {
    return products.inverterBrand?.trim() || CATALOG_DEFAULT_INVERTER_BRAND
  }
  return products.inverterBrand || ""
}

export function resolveDcrInverterSizeForPackage(
  products: ProductSelection,
  fallbackSize?: string,
): string {
  if (isTataDcrPackageSet(products)) return DCR_AS_PER_THE_SET
  return fallbackSize || products.inverterSize || ""
}
function parseNominalSystemKw(...sources: (string | undefined)[]): number {
  for (const source of sources) {
    const match = String(source ?? "").match(/([\d.]+)\s*kW/i)
    if (!match) continue
    const kw = Number.parseFloat(match[1])
    if (!Number.isNaN(kw) && kw > 0) return kw
  }
  return 0
}

/** Map decimal Tata slab labels (3.1kW, 5.1kW) to integer kW the catalog accepts. */
function normalizeStructureSizeForCatalog(size: string): string {
  const kw = parseNominalSystemKw(size)
  if (kw <= 0) return size
  if (Math.abs(kw - 3.1) < 0.05) return "3kW"
  if (Math.abs(kw - 5.1) < 0.05) return "5kW"
  if (Number.isInteger(kw)) return `${kw}kW`
  return `${Math.round(kw)}kW`
}

function normalizeAsPerSetCableSize(size: string | undefined): string | undefined {
  if (!size?.trim()) return size
  if (isAsPerTheSetLabel(size)) return "As per Set"
  return size
}

/** Panel sizes the live product-catalog API accepts (see BACKEND_PRODUCT_CATALOG_API.md). */
const API_CATALOG_PANEL_SIZES_WATTS = [
  440, 445, 530, 540, 545, 550, 555, 560, 570, 580, 590, 600, 610, 620, 625, 630, 640, 650, 660, 670, 680, 690, 700,
] as const

/**
 * Keep exact dealer-entered wattage when possible. Only snap unknown sizes to the nearest
 * catalog SKU when within 2W (typos); otherwise keep the entered value (e.g. 625W).
 */
function normalizePanelSizeForApiCatalog(size: string | undefined): string | undefined {
  if (!size?.trim() || isAsPerTheSetLabel(size)) return size
  const watts = parsePanelSizeWatts(size)
  if (watts <= 0) return size

  if ((API_CATALOG_PANEL_SIZES_WATTS as readonly number[]).includes(watts)) {
    return `${watts}W`
  }

  let nearest: number = API_CATALOG_PANEL_SIZES_WATTS[0]
  let nearestDiff = Math.abs(nearest - watts)
  for (const candidate of API_CATALOG_PANEL_SIZES_WATTS) {
    const diff = Math.abs(candidate - watts)
    if (diff < nearestDiff) {
      nearest = candidate
      nearestDiff = diff
    }
  }
  // Far from every catalog SKU — keep dealer entry for PDF / display round-trip.
  if (nearestDiff > 2) return `${watts}W`
  return `${nearest}W`
}

/** INA is not in the backend catalog yet — map to Adani for validateProductSelection. */
const INA_API_PANEL_BRAND_ALIAS = "Adani"
const INA_API_PANEL_SIZE_ALIAS = "555W"

/** Renew Energy package brand is not in the live catalog yet — map to RenewSys for API. */
const RENEW_ENERGY_API_PANEL_BRAND_ALIAS = "RenewSys"
/** Prefer a catalog-known PDF range key until backend allowlists renew_energy_600_630. */
const RENEW_ENERGY_PDF_RANGE_KEY = "renew_energy_600_630"
const RENEW_ENERGY_API_PDF_RANGE_ALIAS = "renewsys_600_630_bifacial_topcon"

function isInaPanelBrand(brand?: string): boolean {
  return String(brand || "").trim().toLowerCase() === "ina"
}

function isRenewEnergyPanelBrand(brand?: string): boolean {
  const b = String(brand || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
  return b === "renew energy" || b === "renewenergy"
}

/** Catalog alias used only for API — not a dealer-facing brand switch target. */
function isRenewEnergyCatalogAliasBrand(brand?: string): boolean {
  return String(brand || "").trim().toLowerCase() === "renewsys"
}

/**
 * True when the dealer picked a different Non-DCR brand (Adani / Waaree / …).
 * Sticky renewEnergyPackage markers must not override an explicit brand change.
 */
function isExplicitOtherPanelBrand(brand?: string): boolean {
  const b = String(brand || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
  if (!b) return false
  if (b === "renew energy" || b === "renewenergy" || b === "renewsys") return false
  return true
}

/** True when the dealer selected a Renew Energy Non-DCR package (UI / PDF). */
export function isRenewEnergyPanelPackage(products: ProductSelection): boolean {
  // Explicit Adani / Waaree / Tata / etc. wins over leftover Renew Energy markers.
  if (isExplicitOtherPanelBrand(products.panelBrand)) return false

  const record = products as ProductSelection & Record<string, unknown>
  return (
    isRenewEnergyPanelBrand(products.panelBrand) ||
    isRenewEnergyPanelBrand(products.dcrPanelBrand) ||
    pdfRangeKeyValue(record, "pdfPanelRangeKey", "pdf_panel_range_key") === RENEW_ENERGY_PDF_RANGE_KEY ||
    String(record.panelType || record.panel_type || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ") === "renew energy" ||
    record.renewEnergyPackage === true ||
    record.renew_energy_package === true
  )
}

/** True when the dealer selected an INA DCR package (UI / PDF), even if API uses catalog alias. */
export function isInaPanelPackage(products: ProductSelection): boolean {
  const record = products as ProductSelection & Record<string, unknown>
  return (
    isInaPanelBrand(products.panelBrand) ||
    isInaPanelBrand(products.dcrPanelBrand) ||
    pdfRangeKeyValue(record, "pdfPanelRangeKey", "pdf_panel_range_key") === INA_DCR_PANEL_RANGE_KEY ||
    pdfRangeKeyValue(record, "pdfDcrPanelRangeKey", "pdf_dcr_panel_range_key") === INA_DCR_PANEL_RANGE_KEY ||
    String(record.panelType || record.panel_type || "").trim().toLowerCase() === "ina" ||
    record.inaDcrPackage === true ||
    record.ina_dcr_package === true
  )
}

function stripInaPdfFlagsForApi(flags: PdfFlagRecord): PdfFlagRecord {
  const primary = pdfRangeKeyValue(flags, "pdfPanelRangeKey", "pdf_panel_range_key")
  const dcr = pdfRangeKeyValue(flags, "pdfDcrPanelRangeKey", "pdf_dcr_panel_range_key")
  if (primary !== INA_DCR_PANEL_RANGE_KEY && dcr !== INA_DCR_PANEL_RANGE_KEY) return flags

  return {
    ...flags,
    pdfPanelRangeKey: primary === INA_DCR_PANEL_RANGE_KEY ? "" : (flags.pdfPanelRangeKey ?? ""),
    pdfDcrPanelRangeKey: dcr === INA_DCR_PANEL_RANGE_KEY ? "" : (flags.pdfDcrPanelRangeKey ?? ""),
    pdf_panel_range_key: primary === INA_DCR_PANEL_RANGE_KEY ? null : flags.pdf_panel_range_key,
    pdf_dcr_panel_range_key: dcr === INA_DCR_PANEL_RANGE_KEY ? null : flags.pdf_dcr_panel_range_key,
    pdfUsePanelSizeRange: false,
    pdf_use_panel_size_range: false,
  }
}

function withInaApiCatalogMarkers(products: ProductSelection): ProductSelection {
  const record = products as ProductSelection & Record<string, unknown>
  const primaryRange = pdfRangeKeyValue(record, "pdfPanelRangeKey", "pdf_panel_range_key") ?? ""
  const dcrRange = pdfRangeKeyValue(record, "pdfDcrPanelRangeKey", "pdf_dcr_panel_range_key") ?? ""
  const snappedSize = normalizePanelSizeForApiCatalog(products.panelSize) ?? INA_API_PANEL_SIZE_ALIAS
  const snappedDcrSize =
    normalizePanelSizeForApiCatalog(products.dcrPanelSize || products.panelSize) ?? INA_API_PANEL_SIZE_ALIAS
  const next = { ...products } as ProductSelection & Record<string, unknown>
  next.panelBrand = INA_API_PANEL_BRAND_ALIAS
  next.dcrPanelBrand = INA_API_PANEL_BRAND_ALIAS
  next.panelSize = snappedSize
  next.dcrPanelSize = snappedDcrSize
  next.panelType = "INA"
  next.panel_type = "INA"
  next.inaDcrPackage = true
  next.ina_dcr_package = true
  // Keep dealer choice: empty range → PDF shows exact entered W (e.g. 620W), not 500–600W.
  const inaRange = primaryRange || dcrRange || ""
  next.pdfPanelRangeKey = inaRange
  next.pdfDcrPanelRangeKey = dcrRange || primaryRange || ""
  next.pdf_panel_range_key = inaRange || null
  next.pdf_dcr_panel_range_key = dcrRange || primaryRange || null
  next.pdfUsePanelSizeRange = Boolean(inaRange)
  next.pdf_use_panel_size_range = Boolean(inaRange)
  return next as ProductSelection
}

function mapPanelBrandForApiCatalog(brand: string | undefined): string | undefined {
  if (!brand?.trim()) return brand
  if (brand.trim().toLowerCase() === "ina") return INA_API_PANEL_BRAND_ALIAS
  if (isRenewEnergyPanelBrand(brand)) return RENEW_ENERGY_API_PANEL_BRAND_ALIAS
  return brand
}

/** Map newer PDF range keys to catalog-known keys until backend allowlists them. */
function mapPdfPanelRangeKeyForApiCatalog(key: string | undefined | null): string {
  const trimmed = String(key || "").trim()
  if (trimmed === RENEW_ENERGY_PDF_RANGE_KEY) return RENEW_ENERGY_API_PDF_RANGE_ALIAS
  // New 80kW Non-DCR ranges — keep as-is first; stripped candidate retries without flags.
  return trimmed
}

function withRenewEnergyApiCatalogMarkers(products: ProductSelection): ProductSelection {
  const record = products as ProductSelection & Record<string, unknown>
  const primaryRange = pdfRangeKeyValue(record, "pdfPanelRangeKey", "pdf_panel_range_key") ?? ""
  const mappedRange = mapPdfPanelRangeKeyForApiCatalog(primaryRange || RENEW_ENERGY_PDF_RANGE_KEY)
  const next = { ...products } as ProductSelection & Record<string, unknown>
  next.panelBrand = RENEW_ENERGY_API_PANEL_BRAND_ALIAS
  next.panelType = "Renew Energy"
  next.panel_type = "Renew Energy"
  next.renewEnergyPackage = true
  next.renew_energy_package = true
  next.pdfPanelRangeKey = mappedRange
  next.pdf_panel_range_key = mappedRange
  next.pdfUsePanelSizeRange = true
  next.pdf_use_panel_size_range = true
  return next as ProductSelection
}

function normalizePanelBrandAndSizeForApiCatalog(products: ProductSelection): ProductSelection {
  const snapSize = (size?: string) => normalizePanelSizeForApiCatalog(size) ?? size
  let next: ProductSelection = {
    ...products,
    panelBrand: mapPanelBrandForApiCatalog(products.panelBrand) ?? products.panelBrand,
    dcrPanelBrand: mapPanelBrandForApiCatalog(products.dcrPanelBrand) ?? products.dcrPanelBrand,
    nonDcrPanelBrand: mapPanelBrandForApiCatalog(products.nonDcrPanelBrand) ?? products.nonDcrPanelBrand,
    panelSize: snapSize(products.panelSize),
    dcrPanelSize: snapSize(products.dcrPanelSize),
    nonDcrPanelSize: snapSize(products.nonDcrPanelSize),
  }

  const record = next as ProductSelection & Record<string, unknown>
  const primary = pdfRangeKeyValue(record, "pdfPanelRangeKey", "pdf_panel_range_key")
  if (primary) {
    const mapped = mapPdfPanelRangeKeyForApiCatalog(primary)
    if (mapped !== primary) {
      next = {
        ...next,
        pdfPanelRangeKey: mapped,
        pdf_panel_range_key: mapped,
      } as ProductSelection
    }
  }

  return next
}

/** Restore Renew Energy in the form after API round-trip (catalog stores RenewSys alias). */
export function restoreRenewEnergyPanelBrandForForm(products: ProductSelection): ProductSelection {
  if (!isRenewEnergyPanelPackage(products)) return products

  const record = products as ProductSelection & Record<string, unknown>
  const range = String(products.pdfPanelRangeKey || record.pdf_panel_range_key || "").trim()
  const displayRange =
    range === RENEW_ENERGY_API_PDF_RANGE_ALIAS || !range ? RENEW_ENERGY_PDF_RANGE_KEY : range

  return {
    ...products,
    panelBrand: "Renew Energy",
    panelType: "Renew Energy",
    renewEnergyPackage: true,
    pdfPanelRangeKey: displayRange,
    pdfUsePanelSizeRange: true,
  }
}

/** Restore INA in the form after API round-trip (catalog stores Adani alias). */
export function restoreInaPanelBrandForForm(products: ProductSelection): ProductSelection {
  if (!isInaPanelPackage(products)) return products

  const record = products as ProductSelection & Record<string, unknown>
  const useRange =
    products.pdfUsePanelSizeRange === true ||
    record.pdf_use_panel_size_range === true ||
    record.pdf_use_panel_size_range === "true"
  const range = useRange
    ? String(products.pdfPanelRangeKey || record.pdf_panel_range_key || "").trim()
    : ""
  const dcrRange = useRange
    ? String(products.pdfDcrPanelRangeKey || record.pdf_dcr_panel_range_key || "").trim()
    : ""
  const resolvedRange = range || dcrRange || ""

  return {
    ...products,
    panelBrand: "INA",
    dcrPanelBrand: "INA",
    panelType: "INA",
    inaDcrPackage: true,
    // Only restore range when checkbox was explicitly checked — never invent 500–600W.
    pdfPanelRangeKey: resolvedRange,
    pdfUsePanelSizeRange: Boolean(resolvedRange),
  }
}

const CROMPTON_PDF_PANEL_RANGE_KEY = "premier_energy_600_610"
const CROMPTON_PDF_550_BIFACIAL_RANGE_KEY = "premier_energy_540_560_bifacial"

function isCromptonPanelPackage(products: ProductSelection): boolean {
  const record = products as ProductSelection & Record<string, unknown>
  const panelType = String(record.panelType || record.panel_type || "")
    .trim()
    .toLowerCase()
  const brand = String(products.panelBrand || products.dcrPanelBrand || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
  const inverter = String(products.inverterBrand || "")
    .trim()
    .toLowerCase()
  const range = String(products.pdfPanelRangeKey || record.pdf_panel_range_key || "").trim()
  return (
    panelType.includes("crompton") ||
    brand === "crompton set" ||
    range === CROMPTON_PDF_PANEL_RANGE_KEY ||
    range === CROMPTON_PDF_550_BIFACIAL_RANGE_KEY ||
    (brand === "premier energy" && inverter === "crompton")
  )
}

/** Restore Crompton set display: Premier Energy panels + Crompton inverter/ACDB/DCDB + PDF range. */
export function restoreCromptonSetForForm(products: ProductSelection): ProductSelection {
  if (!isCromptonPanelPackage(products)) return products

  const record = products as ProductSelection & Record<string, unknown>
  const range = String(products.pdfPanelRangeKey || record.pdf_panel_range_key || "").trim()
  const phase =
    products.phase === "3-Phase" || products.phase === "1-Phase" ? products.phase : "1-Phase"
  const acdbBrand = String(products.acdb || "").toLowerCase().includes("crompton")
    ? products.acdb
    : `Crompton (${phase})`
  const dcdbBrand = String(products.dcdb || "").toLowerCase().includes("crompton")
    ? products.dcdb
    : `Crompton (${phase})`

  return {
    ...products,
    panelBrand: "Premier Energy",
    dcrPanelBrand: "Premier Energy",
    panelType: "Crompton set",
    inverterBrand: products.inverterBrand?.trim() || "Crompton",
    inverterSize: products.inverterSize?.trim() || products.structureSize?.trim() || "3kW",
    acdb: acdbBrand || `Crompton (${phase})`,
    dcdb: dcdbBrand || `Crompton (${phase})`,
    pdfPanelRangeKey: range || cromptonPdfPanelRangeKeyForPanelSize(products.panelSize || products.dcrPanelSize),
    pdfUsePanelSizeRange: true,
  }
}

function hasExplicitPdfCommercialUnset(products: ProductSelection): boolean {
  const raw = products as ProductSelection & Record<string, unknown>
  return raw.pdfCommercialSet === false || raw.pdf_commercial_set === false
}

/** Keep commercial PDF flag when API/detail merge drops it (backend may not persist yet). */
export function preservePdfDisplayFlagsFromPrior(
  prior: ProductSelection | null | undefined,
  next: ProductSelection,
): ProductSelection {
  if (!prior) return next
  if (hasExplicitPdfCommercialUnset(next)) return next
  if (!isPdfCommercialSet(prior) || isPdfCommercialSet(next)) return next
  return {
    ...next,
    ...buildPdfDisplayFlagsPayload({ ...next, pdfCommercialSet: true }),
  }
}

/** Merge API/list product sources and restore DCR package + INA + PDF display fields. */
export function mergeQuotationProductsForDisplay(raw: unknown): ProductSelection {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null
  const quotationId = String(record?.id || "").trim()
  const priorHint =
    record?.products && typeof record.products === "object" && !Array.isArray(record.products)
      ? (record.products as ProductSelection)
      : undefined
  const merged = mergeQuotationProductSources(raw) as ProductSelection
  const fallback = priorHint ?? ({} as ProductSelection)
  const base = merged && Object.keys(merged).length > 0 ? merged : fallback
  const priorDisplay = priorHint ? restoreDcrPackageDisplayForForm(priorHint) : undefined
  const withIna = preserveInaDisplayFromPrior(priorHint, base)
  const withRenew = preserveRenewEnergyDisplayFromPrior(priorHint, withIna)
  const withPdfFlags = preservePdfDisplayFlagsFromPrior(priorDisplay, withRenew)
  // Restore package display first, then local flags last so unchecked range survives reopen.
  const restored = restoreDcrPackageDisplayForForm(withPdfFlags)
  return applyLocalQuotationEarthing(
    quotationId || undefined,
    applyLocalQuotationPdfFlags(quotationId || undefined, restored),
  )
}

/**
 * Keep Renew Energy panel brand + PDF range when API round-trip replaces catalog alias (RenewSys).
 * Do not force Renew Energy when the dealer switched to Adani / Waaree / another brand.
 */
export function preserveRenewEnergyDisplayFromPrior(
  prior: ProductSelection | null | undefined,
  next: ProductSelection,
): ProductSelection {
  // Dealer changed away from Renew Energy — keep Adani / Waaree / etc.
  if (isExplicitOtherPanelBrand(next.panelBrand)) {
    return next
  }

  const priorDisplay = prior ? restoreDcrPackageDisplayForForm(prior) : null
  if (!priorDisplay || !isRenewEnergyPanelPackage(priorDisplay)) {
    return next
  }

  if (isRenewEnergyPanelPackage(next)) {
    return restoreRenewEnergyPanelBrandForForm(next)
  }

  // Only restore when API returned the catalog alias (or dropped the brand).
  if (!isRenewEnergyCatalogAliasBrand(next.panelBrand) && String(next.panelBrand || "").trim()) {
    return next
  }

  return restoreRenewEnergyPanelBrandForForm({
    ...next,
    panelBrand: "Renew Energy",
    panelType: "Renew Energy",
    renewEnergyPackage: true,
    pdfPanelRangeKey: RENEW_ENERGY_PDF_RANGE_KEY,
    pdfUsePanelSizeRange: true,
    panel_type: "Renew Energy",
    renew_energy_package: true,
    pdf_panel_range_key: RENEW_ENERGY_PDF_RANGE_KEY,
    pdf_use_panel_size_range: true,
  } as ProductSelection)
}

/**
 * Keep INA panel brand + PDF range when API round-trip replaces catalog alias (Adani) without markers.
 */
export function preserveInaDisplayFromPrior(
  prior: ProductSelection | null | undefined,
  next: ProductSelection,
): ProductSelection {
  const priorDisplay = prior ? restoreDcrPackageDisplayForForm(prior) : null
  if (!priorDisplay || !isInaPanelPackage(priorDisplay)) {
    return restoreDcrPackageDisplayForForm(next)
  }

  if (isInaPanelPackage(next)) {
    return restoreDcrPackageDisplayForForm(next)
  }

  const priorRange = String(
    priorDisplay.pdfPanelRangeKey ||
      (priorDisplay as ProductSelection & Record<string, unknown>).pdf_panel_range_key ||
      "",
  ).trim()
  const priorDcrRange = String(
    priorDisplay.pdfDcrPanelRangeKey ||
      (priorDisplay as ProductSelection & Record<string, unknown>).pdf_dcr_panel_range_key ||
      "",
  ).trim()
  const priorUseRange =
    priorDisplay.pdfUsePanelSizeRange === true ||
    (priorDisplay as ProductSelection & Record<string, unknown>).pdf_use_panel_size_range === true
  const resolvedRange = priorUseRange ? priorRange || priorDcrRange || "" : ""

  const merged = {
    ...next,
    panelBrand: "INA",
    dcrPanelBrand: "INA",
    panelType: "INA",
    inaDcrPackage: true,
    pdfPanelRangeKey: resolvedRange,
    pdfDcrPanelRangeKey: priorUseRange ? priorDcrRange || priorRange || "" : "",
    pdfUsePanelSizeRange: Boolean(resolvedRange),
    panel_type: "INA",
    ina_dcr_package: true,
    pdf_panel_range_key: resolvedRange || null,
    pdf_dcr_panel_range_key: priorUseRange ? priorDcrRange || priorRange || null : null,
    pdf_use_panel_size_range: Boolean(resolvedRange),
  } as ProductSelection

  return restoreDcrPackageDisplayForForm(merged)
}

/**
 * When a PDF panel range is selected, backfill catalog-valid quantity if empty.
 * Range checked → allow one extra panel vs the package cap.
 */
export function backfillPanelQuantityForPdfRange(products: ProductSelection): ProductSelection {
  const nominalKw = parseNominalSystemKw(products.structureSize, products.inverterSize)
  if (nominalKw <= 0) return products

  let next = { ...products }

  const primaryRange = pdfRangeKeyValue(next as PdfFlagRecord, "pdfPanelRangeKey", "pdf_panel_range_key") ?? ""
  if (
    primaryRange &&
    (!next.panelQuantity || next.panelQuantity <= 0) &&
    next.panelSize?.trim() &&
    !isAsPerTheSetLabel(next.panelSize)
  ) {
    const qty = panelQuantityForNominalSystemKw(nominalKw, next.panelSize, {
      allow3480W: Boolean(next.allow3480W),
      allowExtraPanel: true,
      panelSize: next.panelSize,
    })
    if (qty > 0) {
      next = { ...next, panelQuantity: qty }
      if (next.systemType === "dcr") {
        next = { ...next, dcrPanelQuantity: qty }
      }
    }
  }

  const dcrRange = pdfRangeKeyValue(next as PdfFlagRecord, "pdfDcrPanelRangeKey", "pdf_dcr_panel_range_key") ?? ""
  if (
    dcrRange &&
    (!next.dcrPanelQuantity || next.dcrPanelQuantity <= 0) &&
    next.dcrPanelSize?.trim() &&
    !isAsPerTheSetLabel(next.dcrPanelSize)
  ) {
    const dcrKw =
      next.systemType === "both"
        ? parseNominalSystemKw(
            String(next.dcrPanelSize || "").includes("kW") ? next.dcrPanelSize : undefined,
            next.structureSize,
          ) || nominalKw / 2
        : nominalKw
    const qty = panelQuantityForNominalSystemKw(dcrKw > 0 ? dcrKw : nominalKw, next.dcrPanelSize, {
      allow3480W: Boolean(next.allow3480W),
      allowExtraPanel: true,
      panelSize: next.dcrPanelSize,
    })
    if (qty > 0) {
      next = { ...next, dcrPanelQuantity: qty }
    }
  }

  const nonDcrRange =
    pdfRangeKeyValue(next as PdfFlagRecord, "pdfNonDcrPanelRangeKey", "pdf_non_dcr_panel_range_key") ?? ""
  if (
    nonDcrRange &&
    (!next.nonDcrPanelQuantity || next.nonDcrPanelQuantity <= 0) &&
    next.nonDcrPanelSize?.trim() &&
    !isAsPerTheSetLabel(next.nonDcrPanelSize)
  ) {
    const nonDcrKw =
      next.systemType === "both"
        ? parseNominalSystemKw(
            String(next.nonDcrPanelSize || "").includes("kW") ? next.nonDcrPanelSize : undefined,
            next.structureSize,
          ) || nominalKw / 2
        : nominalKw
    const qty = panelQuantityForNominalSystemKw(nonDcrKw > 0 ? nonDcrKw : nominalKw, next.nonDcrPanelSize, {
      allow3480W: Boolean(next.allowNonDcr3480W),
      allowExtraPanel: true,
      panelSize: next.nonDcrPanelSize,
    })
    if (qty > 0) {
      next = { ...next, nonDcrPanelQuantity: qty }
    }
  }

  return next
}

/** Tata DCR package rows use “as per the set” — backend catalog still expects concrete SKUs. */
export function isTataDcrPackageSet(products: ProductSelection): boolean {
  const systemType = String(products.systemType || "").trim().toLowerCase()
  const brand = (products.panelBrand || products.dcrPanelBrand || "").trim().toLowerCase()
  if (systemType !== "dcr" || brand !== "tata") return false
  return true
}

export function isTataPanelPackage(products: ProductSelection): boolean {
  const brand = (
    products.panelBrand ||
    products.dcrPanelBrand ||
    products.nonDcrPanelBrand ||
    ""
  )
    .trim()
    .toLowerCase()
  return brand === "tata"
}

function withTataAcdbDcdbAsPerSet(products: ProductSelection): ProductSelection {
  if (!isTataPanelPackage(products)) return products
  return {
    ...products,
    acdb: DCR_AS_PER_THE_SET,
    dcdb: DCR_AS_PER_THE_SET,
  }
}

/**
 * Backend catalog accepts Havells+Elmex / Elmex (1-Phase|3-Phase) for ACDB/DCDB.
 * Map As per the set → defaults, and plain Havells → catalog brands.
 */
function catalogSafeAcdbDcdb(products: ProductSelection): { acdb: string; dcdb: string } {
  const phase: "1-Phase" | "3-Phase" =
    String(products.phase || "").includes("3") ? "3-Phase" : "1-Phase"
  const defaults = defaultAcdbDcdbForPhase(phase)
  return {
    acdb: isAsPerTheSetLabel(products.acdb)
      ? defaults.acdb
      : catalogSafeAcdbDcdbLabel(products.acdb, "acdb", phase),
    dcdb: isAsPerTheSetLabel(products.dcdb)
      ? defaults.dcdb
      : catalogSafeAcdbDcdbLabel(products.dcdb, "dcdb", phase),
  }
}

/**
 * Map DCR package-set fields to catalog-valid values for create/update APIs.
 * PDF flags (applied separately) preserve Tata range / as-per-set display.
 */
export function toCatalogCompatibleProducts(products: ProductSelection): ProductSelection {
  let next: ProductSelection = backfillPanelQuantityForPdfRange(products)

  if (next.structureSize && /[\d.]+kW/i.test(next.structureSize)) {
    const normalizedStructure = normalizeStructureSizeForCatalog(next.structureSize)
    if (normalizedStructure !== next.structureSize) {
      next = { ...next, structureSize: normalizedStructure }
    }
  }

  const earthingWireSize = isAsPerTheSetLabel(next.earthingWireSize)
    ? "As per Set"
    : next.earthingWireSize
  const earthingWireBrand = isAsPerTheSetLabel(next.earthingWireBrand)
    ? "As per Set"
    : next.earthingWireBrand
  next = {
    ...next,
    acCableSize: normalizeAsPerSetCableSize(next.acCableSize) ?? next.acCableSize,
    dcCableSize: normalizeAsPerSetCableSize(next.dcCableSize) ?? next.dcCableSize,
    earthingWireSize,
    earthingWireBrand,
    earthing_wire_size: earthingWireSize,
    earthing_wire_brand: earthingWireBrand,
  } as ProductSelection

  if (isTataDcrPackageSet(next)) {
    const systemKw = parseNominalSystemKw(next.structureSize, next.inverterSize)
    const structureSize = normalizeStructureSizeForCatalog(
      next.structureSize || (systemKw > 0 ? `${systemKw}kW` : "5kW"),
    )
    const panelBrand = next.panelBrand || next.dcrPanelBrand || "Tata"
    next = {
      ...next,
      panelBrand,
      panelSize: DCR_AS_PER_THE_SET,
      panelQuantity: 0,
      dcrPanelBrand: panelBrand,
      dcrPanelSize: DCR_AS_PER_THE_SET,
      dcrPanelQuantity: 0,
      inverterBrand: DCR_AS_PER_THE_SET,
      inverterSize: DCR_AS_PER_THE_SET,
      structureSize,
    }
  } else if (String(next.systemType || "").trim().toLowerCase() === "dcr") {
    next = {
      ...next,
      inverterBrand: next.inverterBrand?.trim() || CATALOG_DEFAULT_INVERTER_BRAND,
    }
  }

  const boxes = catalogSafeAcdbDcdb(next)
  next = { ...next, acdb: boxes.acdb, dcdb: boxes.dcdb }

  next = normalizePanelBrandAndSizeForApiCatalog(next)
  if (isInaPanelPackage(products)) {
    next = withInaApiCatalogMarkers(next)
  }
  if (isRenewEnergyPanelPackage(products)) {
    next = withRenewEnergyApiCatalogMarkers(next)
  }
  return backfillPanelQuantityForPdfRange(next)
}

/** Keep dcrPanel* in sync with primary panel fields for DCR-only quotations. */
export function syncDcrPanelFieldsFromPrimary(products: ProductSelection): ProductSelection {
  if (products.systemType !== "dcr") return products
  if (!products.panelBrand?.trim() && !products.panelSize?.trim()) return products
  return {
    ...products,
    dcrPanelBrand: products.panelBrand || products.dcrPanelBrand || "",
    dcrPanelSize: products.panelSize || products.dcrPanelSize || "",
    dcrPanelQuantity:
      products.panelQuantity != null && products.panelQuantity > 0
        ? products.panelQuantity
        : products.dcrPanelQuantity || 0,
  }
}

/**
 * Restore DCR package-set values in the form after API round-trip (catalog stores 530W / Vsole, etc.).
 * PDF flags and “as per the set” labels are kept for UI + proposal PDF.
 */
export function restoreDcrPackageDisplayForForm(products: ProductSelection): ProductSelection {
  const withIna = restoreInaPanelBrandForForm(products)
  const withRenew = restoreRenewEnergyPanelBrandForForm(withIna)
  const withCrompton = restoreCromptonSetForForm(withRenew)
  // INA / Waaree / etc.: drop stale 500–600W keys unless checkbox was explicitly checked.
  const normalized = stripOptionalPdfRangeUnlessChecked(withCrompton)
  const record = normalized as ProductSelection & Record<string, unknown>
  const existingRange = String(normalized.pdfPanelRangeKey || record.pdf_panel_range_key || "").trim()

  // No optional range selected — keep cleared (do not auto-tick INA 500–600W on reopen).
  if (!existingRange) {
    return withTataAcdbDcdbAsPerSet({
      ...normalized,
      pdfPanelRangeKey: "",
      pdfUsePanelSizeRange: false,
      pdf_panel_range_key: null,
      pdf_use_panel_size_range: false,
    } as ProductSelection)
  }

  if (String(normalized.systemType || "").toLowerCase() !== "dcr") {
    return withTataAcdbDcdbAsPerSet(applyDefaultPdfPanelRanges(normalized))
  }

  const brand = (normalized.panelBrand || normalized.dcrPanelBrand || "").trim().toLowerCase()
  const pdfPanelRangeKey = existingRange

  const isTataDcrPackage =
    brand === "tata" ||
    pdfPanelRangeKey === TATA_DCR_PANEL_RANGE_KEY ||
    String(record.tata_dcr_panel_range || "").trim() === "true"

  const asPerSetPackage =
    isAsPerTheSetLabel(normalized.panelSize) ||
    isAsPerTheSetLabel(normalized.dcrPanelSize) ||
    isAsPerTheSetLabel(normalized.inverterSize) ||
    isAsPerTheSetLabel(normalized.inverterBrand) ||
    isTataDcrPackage

  if (!asPerSetPackage) return withTataAcdbDcdbAsPerSet(applyDefaultPdfPanelRanges(normalized))

  const panelBrand = normalized.panelBrand || normalized.dcrPanelBrand || ""

  return withTataAcdbDcdbAsPerSet(
    applyDefaultPdfPanelRanges({
      ...normalized,
      panelBrand,
      pdfPanelRangeKey: pdfPanelRangeKey || normalized.pdfPanelRangeKey,
      panelSize: DCR_AS_PER_THE_SET,
      panelQuantity: 0,
      dcrPanelBrand: normalized.dcrPanelBrand || panelBrand,
      dcrPanelSize: DCR_AS_PER_THE_SET,
      dcrPanelQuantity: 0,
      inverterBrand: DCR_AS_PER_THE_SET,
      inverterSize: DCR_AS_PER_THE_SET,
    }),
  )
}

/** Catalog-safe products payload for create/update APIs (keeps INA markers for round-trip). */
export function productsForApiUpdate(products: ProductSelection): ProductSelection {
  const synced = syncDcrPanelFieldsFromPrimary(products)
  const withQty = backfillPanelQuantityForPdfRange(synced)
  const catalogSafe = toCatalogCompatibleProducts(withQty)
  const flags = buildPdfDisplayFlagsPayload(withQty) as PdfFlagRecord
  if (isRenewEnergyPanelPackage(withQty)) {
    const renewSafe = withRenewEnergyApiCatalogMarkers(catalogSafe)
    return {
      ...renewSafe,
      ...flags,
      panelBrand: RENEW_ENERGY_API_PANEL_BRAND_ALIAS,
      panelType: "Renew Energy",
      panel_type: "Renew Energy",
      renewEnergyPackage: true,
      renew_energy_package: true,
      pdfPanelRangeKey: mapPdfPanelRangeKeyForApiCatalog(
        String(flags.pdfPanelRangeKey || RENEW_ENERGY_PDF_RANGE_KEY),
      ),
      pdf_panel_range_key: mapPdfPanelRangeKeyForApiCatalog(
        String(flags.pdfPanelRangeKey || RENEW_ENERGY_PDF_RANGE_KEY),
      ),
    } as ProductSelection
  }
  if (!isInaPanelPackage(withQty)) {
    if (isCromptonPanelPackage(withQty)) {
      return {
        ...catalogSafe,
        ...flags,
        panelBrand: "Premier Energy",
        dcrPanelBrand: "Premier Energy",
        panelType: "Crompton set",
        panel_type: "Crompton set",
        pdfPanelRangeKey:
          String(flags.pdfPanelRangeKey || withQty.pdfPanelRangeKey || CROMPTON_PDF_PANEL_RANGE_KEY),
        pdf_panel_range_key:
          String(flags.pdfPanelRangeKey || withQty.pdfPanelRangeKey || CROMPTON_PDF_PANEL_RANGE_KEY),
      } as ProductSelection
    }
    return { ...catalogSafe, ...flags } as ProductSelection
  }
  return {
    ...catalogSafe,
    ...flags,
    panelType: "INA",
    panel_type: "INA",
    inaDcrPackage: true,
    ina_dcr_package: true,
  } as ProductSelection
}

/** Merge catalog-safe products with explicit PDF flag clears for updateProducts. */
export function productsWithPdfDisplayFlags(products: ProductSelection): ProductSelection {
  return productsForApiUpdate(products)
}

export function isProductsValidationApiError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const msg = error.message.toLowerCase()
  return (
    msg.includes("invalid input") ||
    msg.includes("invalid product") ||
    msg.includes("product catalog") ||
    msg.includes("val_003") ||
    msg.includes("not allowed") ||
    msg.includes("not in catalog") ||
    msg.includes("panel brand") ||
    msg.includes("panelbrand") ||
    msg.includes("enum") ||
    msg.includes("validation")
  )
}

function dedupeProductPayloads(payloads: ProductSelection[]): ProductSelection[] {
  const seen = new Set<string>()
  const out: ProductSelection[] = []
  for (const payload of payloads) {
    const key = JSON.stringify(payload)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(payload)
  }
  return out
}

/** Try progressively simpler catalog-safe payloads until the API accepts one. */
export function buildProductsApiPayloadCandidates(products: ProductSelection): ProductSelection[] {
  const synced = syncDcrPanelFieldsFromPrimary(products)
  const withQty = backfillPanelQuantityForPdfRange(synced)
  const withFlags = productsForApiUpdate(products)
  const catalogSafe = toCatalogCompatibleProducts(withQty)
  const strippedInaFlags = stripInaPdfFlagsForApi(buildPdfDisplayFlagsPayload(withQty) as PdfFlagRecord)
  const inaWithoutPdfRange = isInaPanelPackage(products)
    ? ({
        ...catalogSafe,
        ...strippedInaFlags,
        panelType: "INA",
        panel_type: "INA",
        inaDcrPackage: true,
        ina_dcr_package: true,
      } as ProductSelection & Record<string, unknown>)
    : null
  const stripped = stripPdfDisplayFlags(catalogSafe)

  // Some live catalogs still max structure sizes at 20kW — retry large commercial sets with 20kW structure SKU.
  const structureKw = parseNominalSystemKw(catalogSafe.structureSize)
  const structureCapped =
    structureKw > 20
      ? stripPdfDisplayFlags({ ...catalogSafe, structureSize: "20kW" })
      : null

  const candidates = dedupeProductPayloads(
    [
      withFlags,
      ...(inaWithoutPdfRange ? [inaWithoutPdfRange] : []),
      stripped,
      ...(structureCapped ? [structureCapped] : []),
    ].filter(Boolean) as ProductSelection[],
  )

  // Commercial DCR/BOTH: every candidate must keep the commercial flag + subsidy 0.
  // Otherwise a catalog-retry stripped payload loses the flag and the API rejects with
  // "centralSubsidy is required for dcr and both system types".
  if (!isPdfCommercialSet(products)) return candidates

  const commercialFlags = {
    ...buildPdfDisplayFlagsPayload(products),
    centralSubsidy: 0,
    stateSubsidy: 0,
    isCommercial: true,
  }

  return dedupeProductPayloads(
    candidates.map(
      (payload) =>
        ({
          ...payload,
          ...commercialFlags,
        }) as ProductSelection,
    ),
  )
}

export async function persistQuotationProducts<T>(
  updateFn: (payload: ProductSelection) => Promise<T>,
  products: ProductSelection,
  options?: { quotationId?: string },
): Promise<T> {
  const candidates = buildProductsApiPayloadCandidates(products)
  let lastError: unknown
  for (const payload of candidates) {
    try {
      const result = await updateFn(payload)
      if (options?.quotationId) {
        writeLocalQuotationPdfFlags(options.quotationId, products)
        writeLocalQuotationEarthing(options.quotationId, products)
      }
      return result
    } catch (error) {
      lastError = error
      if (!isProductsValidationApiError(error)) throw error
    }
  }
  throw lastError
}

/** @deprecated use buildPdfDisplayFlagsPayload */
export function extractPdfDisplayFlags(products: ProductSelection): Partial<ProductSelection> {
  return buildPdfDisplayFlagsPayload(products)
}

export function hasPdfDisplayFlags(flags: Partial<ProductSelection>): boolean {
  return Boolean(
    flags.pdfPanelRangeKey ||
      flags.pdfDcrPanelRangeKey ||
      flags.pdfNonDcrPanelRangeKey ||
      flags.pdfUsePanelSizeRange ||
      flags.pdfUseInverterBrandOptions ||
      flags.pdfCommercialSet,
  )
}

/** Body for POST /customers — only fields the API schema documents. */
export function buildCustomerCreatePayload(customer: Customer): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    firstName: customer.firstName,
    lastName: customer.lastName,
    mobile: customer.mobile,
    address: customer.address,
  }
  if (customer.email?.trim()) {
    payload.email = customer.email.trim()
  }
  return payload
}

export function buildCustomerCreatePayloadWithNotes(customer: Customer): Record<string, unknown> {
  const payload = buildCustomerCreatePayload(customer)
  if (customer.remarks?.trim()) {
    const notes = customer.remarks.trim()
    payload.notes = notes
    payload.remarks = notes
  }
  if (customer.leadSource?.trim()) {
    payload.leadSource = customer.leadSource.trim()
    payload.lead_source = customer.leadSource.trim()
  }
  if (customer.campaignName?.trim()) {
    payload.campaignName = customer.campaignName.trim()
    payload.campaign_name = customer.campaignName.trim()
  }
  return payload
}

export function normalizeCustomersListResponse(response: unknown): Array<{
  id: string
  mobile?: string
  dealerId?: string
  dealerName?: string
  dealers?: string[]
  dealer?: { firstName?: string; lastName?: string; username?: string }
}> {
  const pickList = (): unknown[] => {
    if (Array.isArray(response)) return response
    const r = response as Record<string, unknown>
    if (Array.isArray(r.customers)) return r.customers
    const data = r.data as Record<string, unknown> | undefined
    if (data && Array.isArray(data.customers)) return data.customers
    return []
  }

  return pickList().map((row) => {
    const c = (row || {}) as Record<string, unknown>
    const nestedDealer = c.dealer as Record<string, unknown> | undefined
    return {
      id: String(c.id || ""),
      mobile: typeof c.mobile === "string" ? c.mobile : undefined,
      dealerId: typeof c.dealerId === "string" ? c.dealerId : typeof c.dealer_id === "string" ? c.dealer_id : undefined,
      dealerName:
        typeof c.dealerName === "string"
          ? c.dealerName
          : typeof c.dealer_name === "string"
            ? c.dealer_name
            : undefined,
      dealers: Array.isArray(c.dealers) ? (c.dealers as string[]) : undefined,
      dealer: nestedDealer
        ? {
            firstName: typeof nestedDealer.firstName === "string" ? nestedDealer.firstName : undefined,
            lastName: typeof nestedDealer.lastName === "string" ? nestedDealer.lastName : undefined,
            username: typeof nestedDealer.username === "string" ? nestedDealer.username : undefined,
          }
        : undefined,
    }
  })
}

export function normalizeMobileForMatch(value: string): string {
  return String(value || "").replace(/\D/g, "")
}

export function normalizeQuotationsListResponse(response: unknown): Record<string, unknown>[] {
  if (Array.isArray(response)) return response as Record<string, unknown>[]
  const r = response as Record<string, unknown>
  if (Array.isArray(r.quotations)) return r.quotations as Record<string, unknown>[]
  const data = r.data as Record<string, unknown> | undefined
  if (data && Array.isArray(data.quotations)) return data.quotations as Record<string, unknown>[]
  return []
}

export function resolveDealerNameFromQuotationRow(row: unknown): string {
  if (!row || typeof row !== "object") return "Unknown Dealer"
  const q = row as Record<string, unknown>
  const nested = q.dealer as Record<string, unknown> | undefined
  if (nested && typeof nested === "object") {
    const fullName = `${nested.firstName || ""} ${nested.lastName || ""}`.trim()
    if (fullName) return fullName
    if (typeof nested.username === "string" && nested.username.trim()) return nested.username.trim()
  }
  for (const key of ["dealerName", "dealer_name", "assignedDealerName", "assigned_dealer_name"]) {
    const val = q[key]
    if (typeof val === "string" && val.trim()) return val.trim()
  }
  return "Unknown Dealer"
}

export function resolveDealerNameFromCustomerRow(row: unknown): string | null {
  if (!row || typeof row !== "object") return null
  const c = row as Record<string, unknown>
  if (Array.isArray(c.dealers) && c.dealers.length > 0) {
    const first = c.dealers.find((d) => typeof d === "string" && d.trim())
    if (typeof first === "string") return first.trim()
  }
  for (const key of ["dealerName", "dealer_name"]) {
    const val = c[key]
    if (typeof val === "string" && val.trim()) return val.trim()
  }
  const nested = c.dealer as Record<string, unknown> | undefined
  if (nested && typeof nested === "object") {
    const fullName = `${nested.firstName || ""} ${nested.lastName || ""}`.trim()
    if (fullName) return fullName
    if (typeof nested.username === "string" && nested.username.trim()) return nested.username.trim()
  }
  return null
}

export function findQuotationRowByMobile(list: unknown[], mobile: string): Record<string, unknown> | null {
  const target = normalizeMobileForMatch(mobile)
  if (!target) return null
  for (const row of list) {
    if (!row || typeof row !== "object") continue
    const q = row as Record<string, unknown>
    const customer = q.customer as Record<string, unknown> | undefined
    const rowMobile = normalizeMobileForMatch(
      String(q.mobile || q.customerMobile || q.customer_mobile || customer?.mobile || ""),
    )
    if (rowMobile && rowMobile === target) return q
  }
  return null
}

export function formatExistingCustomerAssignedError(dealerName: string): string {
  const label = dealerName.trim() || "Unknown Dealer"
  return `This customer already exists and is assigned to ${label}. Please update the existing quotation instead of creating a new one.`
}

export function formatDuplicateQuotationError(dealerName: string): string {
  const label = dealerName.trim() || "Unknown Dealer"
  return `A quotation already exists for this mobile number. This customer is assigned to ${label}. Please update the existing quotation instead of creating a fresh one.`
}
