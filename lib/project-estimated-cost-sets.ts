/**
 * Project Estimated Cost — system “set” templates from Chairbord PI / quotation PDFs
 * (Buyer’s Ref like 3KW 1PH, 5KW 3PH). Selecting a set prefills every BOM row needed
 * for that size, with the PI quantity and rate already filled.
 *
 * Line items follow the uploaded PI quotations:
 * - 3KW 1PH — Quotation 224 (Pankaj Kumar)
 * - 5KW 1PH — Quotation 236 (Lila Devi)
 * - 5KW 3PH — Quotation 231 (Hemsingh Panwar)
 * - 6KW 3PH — Quotation 226 (Ram Avtar Bairwa)
 * - 10KW 3PH — Quotation 227 (Manee Devi)
 */

import type { PanelContentType, PanelSpec, StructureMeasurement } from "@/lib/catalog-component-pricing"

export type EstimatedCostSetId =
  | "3kw-1ph"
  | "5kw-1ph"
  | "5kw-3ph"
  | "6kw-3ph"
  | "10kw-3ph"

export type EstimatedCostSetOption = {
  id: EstimatedCostSetId
  label: string
  /** Buyer’s Ref style shown on PI PDFs */
  orderRef: string
}

export const PROJECT_ESTIMATED_COST_SET_OPTIONS: EstimatedCostSetOption[] = [
  { id: "3kw-1ph", label: "3kW · 1-Phase", orderRef: "3KW 1PH" },
  { id: "5kw-1ph", label: "5kW · 1-Phase", orderRef: "5KW 1PH" },
  { id: "5kw-3ph", label: "5kW · 3-Phase", orderRef: "5KW 3PH" },
  { id: "6kw-3ph", label: "6kW · 3-Phase", orderRef: "6KW 3PH" },
  { id: "10kw-3ph", label: "10kW · 3-Phase", orderRef: "10KW 3PH" },
]

export const DEFAULT_ESTIMATED_COST_SET_ID: EstimatedCostSetId = "3kw-1ph"

export type EstimatedPanelLine = {
  contentType: PanelContentType
  spec: PanelSpec
  watt: number
  /** PDF panel unit rate (₹ / NOS) — converted to per-watt when Price set has no match */
  unitRate: number
  qty: number
  label?: string
  brand?: string
}

export type EstimatedInverterLine = {
  kw: number
  phases: string
  singleString: string
  price: number
  label?: string
  brand?: string
}

export type EstimatedStructureLine = {
  product: string
  measurement: StructureMeasurement
  weightKg: number
  perKgPrice: number
  perPiecePrice: number
  qty: number
}

export type EstimatedCableLine = {
  mmThickness: number
  perMeterPrice: number
  meters: number
  label?: string
  brand?: string
}

export type EstimatedMeterLine = {
  phases: string
  price: number
  qty: number
  label?: string
  brand?: string
}

export type EstimatedAccessoryLine = {
  product: string
  price: number
  qty: number
}

export type EstimatedOtherLine = {
  product: string
  price: number
  qty: number
}

export type EstimatedCostSetTemplate = {
  id: EstimatedCostSetId
  panels: EstimatedPanelLine[]
  inverters: EstimatedInverterLine[]
  structures: EstimatedStructureLine[]
  cables: EstimatedCableLine[]
  meters: EstimatedMeterLine[]
  accessories: EstimatedAccessoryLine[]
  others: EstimatedOtherLine[]
}

function piece(
  product: string,
  qty: number,
  perPiecePrice: number,
): EstimatedStructureLine {
  return {
    product,
    measurement: "piece",
    weightKg: 0,
    perKgPrice: 0,
    perPiecePrice,
    qty,
  }
}

function kg(product: string, qtyKg: number, perKgPrice: number): EstimatedStructureLine {
  return {
    product,
    measurement: "kg",
    weightKg: 1,
    perKgPrice,
    perPiecePrice: 0,
    qty: qtyKg,
  }
}

function structureLines(opts: {
  firstTube: { product: string; qty: number; rate: number }
  tube60: number
  tube40: number
  plateKg: number
  btb: number
  boltKg: number
  nutKg: number
  lokRate?: number
}): EstimatedStructureLine[] {
  return [
    piece(opts.firstTube.product, opts.firstTube.qty, opts.firstTube.rate),
    piece("G.P. TUBES 60*40*2.0MM(18)", opts.tube60, 1571.42),
    piece("G.P. TUBES 40*40*2.0MM(14)", opts.tube40, 1239.83),
    kg("H R PLATE / BASE PLATE", opts.plateKg, 65),
    piece("BTB 12*125 (FASTENER)", opts.btb, 15),
    kg("GI L BOLT (J HOOK)", opts.boltKg, 110),
    kg("NUT BOLT/GI BNW", opts.nutKg, 95),
    piece("LOKFIX S: 0.5 LTR (Fastener Chemical)", 1, opts.lokRate ?? 325),
  ]
}

function cable(
  label: string,
  mmThickness: number,
  meters: number,
  perMeterPrice: number,
  brand: string,
): EstimatedCableLine {
  return { label, mmThickness, meters, perMeterPrice, brand }
}

function accessories(opts: {
  phase: "1-Phase" | "3-Phase"
  rodPrice: number
  rodQty?: number
  backFillQty: number
  inlineMeters: number
  saddleQty: number
  mc4Qty: number
  dcdbPrice: number
  meterBox?: { product: string; price: number }
}): EstimatedAccessoryLine[] {
  const rows: EstimatedAccessoryLine[] = [
    { product: "EARTHING ROD 1 MTR CBR", price: opts.rodPrice, qty: opts.rodQty ?? 3 },
    { product: "14MM X 1MTR LA THREAD", price: 255, qty: 1 },
    { product: "EARTHING BACK FILL COMPOUND BAG 25KG", price: 115, qty: opts.backFillQty },
    opts.phase === "1-Phase"
      ? { product: "ACDB 1PHASE 2 POLE (HAVELLS)", price: 875, qty: 1 }
      : { product: "ACDB 3PHASE 4 POLE JMP", price: 2200, qty: 1 },
    {
      product: "DCDB 1 IN 1OUT 600VOLT SPD 25AMP FUSE",
      price: opts.dcdbPrice,
      qty: 1,
    },
    { product: "CABLE TIE", price: 115, qty: 1 },
    { product: "INLINE PIPE/DRIP PIPE 16MM", price: 7, qty: opts.inlineMeters },
    { product: "PVC CABLE CHANNEL 45x45", price: 80, qty: 1 },
    { product: "PVC SADDLE 16 MM", price: 75, qty: opts.saddleQty },
    { product: "SOLAR CONNECTROC MC4 (LQ-1)", price: 19, qty: opts.mc4Qty },
  ]
  if (opts.meterBox) {
    rows.push({ product: opts.meterBox.product, price: opts.meterBox.price, qty: 1 })
  }
  return rows
}

function meter(phase: "1-Phase" | "3-Phase"): EstimatedMeterLine[] {
  return [
    {
      phases: phase,
      price: phase === "1-Phase" ? 1800 : 2910,
      qty: 1,
      label: phase === "1-Phase" ? "SOLAR METER 1 PHASE" : "SOLAR METER 3 PHASE",
    },
  ]
}

export const PROJECT_ESTIMATED_COST_SETS: Record<EstimatedCostSetId, EstimatedCostSetTemplate> = {
  "3kw-1ph": {
    id: "3kw-1ph",
    panels: [
      {
        contentType: "dcr",
        spec: "Topcon",
        watt: 610,
        unitRate: 15030,
        qty: 5,
        label: "WAAREE SOLAR PANEL 610 WATT(DCR)",
        brand: "Waaree",
      },
    ],
    inverters: [
      {
        kw: 3.6,
        phases: "1-Phase",
        singleString: "Single string",
        price: 15100,
        label: "3.6KWP-GTI-1PH-POLYCAB",
        brand: "Polycab",
      },
    ],
    structures: structureLines({
      firstTube: { product: "G.P. TUBES 72*72*2.0 MM(25)", qty: 2, rate: 2327.26 },
      tube60: 1,
      tube40: 3,
      plateKg: 11.4,
      btb: 24,
      boltKg: 0.9,
      nutKg: 2.84,
    }),
    cables: [
      cable("1C*4 SQMM COPPER FLEXIBLE POLYCAB", 4, 60, 57, "Polycab"),
      cable("2C*6 SQMM AI ARMAD CABLE POLYCAB", 6, 14, 73, "Polycab"),
      cable("DC CABLE 1CX4 SQMM 50MM POLYCAB", 4, 18, 51, "Polycab"),
    ],
    meters: meter("1-Phase"),
    accessories: accessories({
      phase: "1-Phase",
      rodPrice: 185,
      backFillQty: 1,
      inlineMeters: 25,
      saddleQty: 1,
      mc4Qty: 4,
      dcdbPrice: 850,
    }),
    others: [{ product: "Other Item's", price: 9500, qty: 1 }],
  },
  "5kw-1ph": {
    id: "5kw-1ph",
    panels: [
      {
        contentType: "dcr",
        spec: "Topcon",
        watt: 555,
        unitRate: 12265.5,
        qty: 9,
        label: "ADANI SOLAR PANEL 555 WATT(DCR)",
        brand: "Adani",
      },
    ],
    inverters: [
      {
        kw: 5.4,
        phases: "1-Phase",
        singleString: "Single string",
        price: 22435,
        label: "5.4KWP-GTI-1PH 1MPPT VSOLE",
        brand: "Vsole",
      },
    ],
    structures: structureLines({
      firstTube: { product: "G.P. TUBES 72*72*2.0 MM(25)", qty: 2.5, rate: 2327.26 },
      tube60: 3,
      tube40: 4,
      plateKg: 11.4,
      btb: 24,
      boltKg: 1.62,
      nutKg: 5.22,
    }),
    cables: [
      cable("1C*2.5 SQMM COPPER FLEXIBLE POLYCAB", 2.5, 20, 36.5, "Polycab"),
      cable("2C*6 SQMM AI ARMAD CABLE POLYCAB", 6, 5, 73, "Polycab"),
      cable("DC CABLE 1CX4 SQMM 50MM POLYCAB", 4, 15, 51, "Polycab"),
    ],
    meters: meter("1-Phase"),
    accessories: accessories({
      phase: "1-Phase",
      rodPrice: 185,
      backFillQty: 1,
      inlineMeters: 15,
      saddleQty: 1,
      mc4Qty: 4,
      dcdbPrice: 850,
    }),
    others: [{ product: "Other Item's", price: 13000, qty: 1 }],
  },
  "5kw-3ph": {
    id: "5kw-3ph",
    panels: [
      {
        contentType: "dcr",
        spec: "Topcon",
        watt: 720,
        unitRate: 16740,
        qty: 7,
        label: "AVAADA SOLAR PANEL 720 WATT(DCR)",
        brand: "Avaada",
      },
    ],
    inverters: [
      {
        kw: 5,
        phases: "3-Phase",
        singleString: "Single string",
        price: 38850,
        label: "5KWP-GTI-3PH-1MPPT-VSOLE",
        brand: "Vsole",
      },
    ],
    structures: structureLines({
      firstTube: { product: "G.P. TUBES 72*72*2.0 MM(25)", qty: 2, rate: 2327.26 },
      tube60: 3,
      tube40: 4,
      plateKg: 11.4,
      btb: 24,
      boltKg: 1.26,
      nutKg: 4.71,
    }),
    cables: [
      cable("1C*4 SQMM FLEXIBLE JMP", 4, 65, 46, "JMP"),
      cable("4C*10 SQMM AI ARMD CABLE JMP", 10, 7, 94, "JMP"),
      cable("DC CABLE 1CX4 SQMM 50MM POLYCAB", 4, 20, 51, "Polycab"),
    ],
    meters: meter("3-Phase"),
    accessories: accessories({
      phase: "3-Phase",
      rodPrice: 185,
      backFillQty: 1,
      inlineMeters: 30,
      saddleQty: 2,
      mc4Qty: 2,
      dcdbPrice: 1450,
      meterBox: { product: "INDO METER BOX 3PH", price: 650 },
    }),
    others: [{ product: "Other Item's", price: 14000, qty: 1 }],
  },
  "6kw-3ph": {
    id: "6kw-3ph",
    panels: [
      {
        contentType: "dcr",
        spec: "Topcon",
        watt: 615,
        unitRate: 14944.5,
        qty: 5,
        label: "WAAREE SOLAR PANEL 615W(DCR)",
        brand: "Waaree",
      },
      {
        contentType: "nonDcr",
        spec: "Topcon",
        watt: 620,
        unitRate: 8184,
        qty: 5,
        label: "WAAREE SOLAR PANEL 620W(NDCR)",
        brand: "Waaree",
      },
    ],
    inverters: [
      {
        kw: 8,
        phases: "3-Phase",
        singleString: "Single string",
        price: 43905,
        label: "8KWP-GTI-3PH-1MPPT-POLYCAB",
        brand: "Polycab",
      },
    ],
    structures: structureLines({
      firstTube: { product: "G.P. TUBES 72*72*2.0 MM(25)", qty: 2.5, rate: 2327.26 },
      tube60: 3.5,
      tube40: 5,
      plateKg: 11.4,
      btb: 24,
      boltKg: 1.8,
      nutKg: 5.22,
    }),
    cables: [
      cable("1C*4 SQMM FLEXIBLE JMP", 4, 75, 46, "JMP"),
      cable("4C*10 SQMM AI ARMD CABLE JMP", 10, 3, 94, "JMP"),
      cable("DC CABLE 1CX4 SQMM 50MM POLYCAB", 4, 60, 51, "Polycab"),
    ],
    meters: meter("3-Phase"),
    accessories: accessories({
      phase: "3-Phase",
      rodPrice: 335,
      backFillQty: 2,
      inlineMeters: 60,
      saddleQty: 2,
      mc4Qty: 4,
      dcdbPrice: 1450,
    }),
    others: [{ product: "Other Item's", price: 14500, qty: 1 }],
  },
  "10kw-3ph": {
    id: "10kw-3ph",
    panels: [
      {
        contentType: "dcr",
        spec: "Topcon",
        watt: 610,
        unitRate: 15030,
        qty: 5,
        label: "WAAREE SOLAR PANEL 610 WATT(DCR)",
        brand: "Waaree",
      },
      {
        contentType: "nonDcr",
        spec: "Topcon",
        watt: 620,
        unitRate: 8184,
        qty: 11,
        label: "WAAREE SOLAR PANEL 620W(NDCR)",
        brand: "Waaree",
      },
    ],
    inverters: [
      {
        kw: 10,
        phases: "3-Phase",
        singleString: "Multi string",
        price: 44731,
        label: "10KWP-GTI-3PH-2MPPT-POLYCAB",
        brand: "Polycab",
      },
    ],
    structures: structureLines({
      firstTube: { product: "G.P. TUBES 60*60*2.0MM(22)", qty: 1, rate: 1955 },
      tube60: 4.5,
      tube40: 8,
      plateKg: 11.4,
      btb: 78,
      boltKg: 2.88,
      nutKg: 9.21,
      lokRate: 555,
    }),
    cables: [
      cable("1C*4 SQMM FLEXIBLE JMP", 4, 25, 46, "JMP"),
      cable("4C*10 SQMM AI ARMD CABLE POLYCAB", 10, 20, 94, "Polycab"),
      cable("DC CABLE 1CX4 SQMM 50MM POLYCAB", 4, 28, 51, "Polycab"),
    ],
    meters: meter("3-Phase"),
    accessories: accessories({
      phase: "3-Phase",
      rodPrice: 185,
      backFillQty: 1,
      inlineMeters: 22,
      saddleQty: 2,
      mc4Qty: 6,
      dcdbPrice: 1450,
      meterBox: { product: "INDO METER BOX 3PH", price: 650 },
    }),
    others: [{ product: "Other Item's", price: 22500, qty: 1 }],
  },
}

export function getEstimatedCostSetTemplate(id: string): EstimatedCostSetTemplate | null {
  if (id in PROJECT_ESTIMATED_COST_SETS) {
    return PROJECT_ESTIMATED_COST_SETS[id as EstimatedCostSetId]
  }
  return null
}

export function estimatedCostSetRowCount(id: EstimatedCostSetId): number {
  const template = PROJECT_ESTIMATED_COST_SETS[id]
  return (
    template.panels.length +
    template.inverters.length +
    template.structures.length +
    template.cables.length +
    template.meters.length +
    template.accessories.length +
    template.others.length
  )
}
