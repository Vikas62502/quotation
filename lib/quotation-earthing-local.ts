import type { ProductSelection } from "@/lib/quotation-context"

const STORAGE_PREFIX = "quotation_earthing_"

type StoredEarthing = {
  earthingWireBrand: string
  earthingWireSize: string
}

function storageKey(quotationId: string): string {
  return `${STORAGE_PREFIX}${quotationId}`
}

function readPair(products: ProductSelection): StoredEarthing {
  const raw = products as ProductSelection & Record<string, unknown>
  return {
    earthingWireBrand: String(products.earthingWireBrand || raw.earthing_wire_brand || "").trim(),
    earthingWireSize: String(products.earthingWireSize || raw.earthing_wire_size || "").trim(),
  }
}

export function readLocalQuotationEarthing(quotationId: string): StoredEarthing | null {
  if (typeof window === "undefined" || !quotationId.trim()) return null
  try {
    const raw = localStorage.getItem(storageKey(quotationId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredEarthing>
    const earthingWireBrand = String(parsed?.earthingWireBrand || "").trim()
    const earthingWireSize = String(parsed?.earthingWireSize || "").trim()
    if (!earthingWireBrand && !earthingWireSize) return null
    return { earthingWireBrand, earthingWireSize }
  } catch {
    return null
  }
}

/** Remember the brand and size the user picked so a refresh does not fall back to JMP / As per Set. */
export function writeLocalQuotationEarthing(quotationId: string, products: ProductSelection): void {
  if (typeof window === "undefined" || !quotationId.trim()) return
  const pair = readPair(products)
  if (!pair.earthingWireBrand && !pair.earthingWireSize) return
  try {
    localStorage.setItem(storageKey(quotationId), JSON.stringify(pair))
  } catch {
    // ignore quota / private mode
  }
}

/**
 * Use the last saved choice when the quotation payload omitted earthing
 * or still has the package default after the user picked something else.
 */
export function applyLocalQuotationEarthing(
  quotationId: string | undefined,
  products: ProductSelection,
): ProductSelection {
  if (!quotationId) return products
  const saved = readLocalQuotationEarthing(quotationId)
  if (!saved) return products
  const api = readPair(products)
  const brand = saved.earthingWireBrand || api.earthingWireBrand
  const size = saved.earthingWireSize || api.earthingWireSize
  if (!brand && !size) return products
  if (brand === api.earthingWireBrand && size === api.earthingWireSize) return products
  return {
    ...products,
    earthingWireBrand: brand,
    earthingWireSize: size,
    earthing_wire_brand: brand,
    earthing_wire_size: size,
  } as ProductSelection
}
