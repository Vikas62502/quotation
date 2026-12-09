/**
 * Project Estimated Cost — system “set” templates from Chairbord PI / quotation PDFs
 * (Buyer’s Ref like 3KW 1PH, 5KW 3PH). Selecting a set prefills BOM rows; unit prices
 * prefer Admin Price set when a match exists, else the PDF rate below.
 *
 * Rates/qty for structure + accessories + cables calibrated from PI Quotation
 * (e.g. Quotation No. 236 — Buyer’s Ref 5KW 1PH).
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

export type EstimatedPanelLine = {
  contentType: PanelContentType
  spec: PanelSpec
  watt: number
  /** PDF panel unit rate (₹ / NOS) — converted to per-watt when Price set has no match */
  unitRate: number
  qty: number
  label?: string
}

export type EstimatedInverterLine = {
  kw: number
  phases: string
  singleString: string
  price: number
  label?: string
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
}

export type EstimatedMeterLine = {
  phases: string
  price: number
  qty: number
  label?: string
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

/** Unit rates from PI Quotation 236 (5KW 1PH). */
const PI_STRUCTURE_RATES = {
  t72: 2327.26,
  t60: 1571.42,
  t40: 1239.83,
  platePerKg: 65,
  btb: 15,
  boltPerKg: 110,
  nutPerKg: 95,
  lok: 325,
} as const

/**
 * Structure BOM — rates from uploaded PI; quantities scale by system size.
 * `exact5kw1ph` mirrors Quotation 236 line items.
 */
function structureBom(scale: "small" | "mid" | "large" | "exact5kw1ph"): EstimatedStructureLine[] {
  const q =
    scale === "exact5kw1ph"
      ? { t72: 2.5, t60: 3, t40: 4, plateKg: 11.4, btb: 24, boltKg: 1.62, nutKg: 5.22, lok: 1 }
      : scale === "small"
        ? { t72: 2, t60: 2.5, t40: 3, plateKg: 8, btb: 16, boltKg: 1.2, nutKg: 3.5, lok: 1 }
        : scale === "mid"
          ? { t72: 2.5, t60: 3, t40: 4, plateKg: 11.4, btb: 24, boltKg: 1.62, nutKg: 5.22, lok: 1 }
          : { t72: 5, t60: 6, t40: 8, plateKg: 20, btb: 40, boltKg: 3, nutKg: 10, lok: 2 }

  const r = PI_STRUCTURE_RATES
  return [
    {
      product: "G.P. TUBES 72*72",
      measurement: "piece",
      weightKg: 0,
      perKgPrice: 0,
      perPiecePrice: r.t72,
      qty: q.t72,
    },
    {
      product: "G.P. TUBES 60*40",
      measurement: "piece",
      weightKg: 0,
      perKgPrice: 0,
      perPiecePrice: r.t60,
      qty: q.t60,
    },
    {
      product: "G.P. TUBES 40*40",
      measurement: "piece",
      weightKg: 0,
      perKgPrice: 0,
      perPiecePrice: r.t40,
      qty: q.t40,
    },
    {
      product: "H R PLATE",
      measurement: "kg",
      weightKg: 1,
      perKgPrice: r.platePerKg,
      perPiecePrice: 0,
      qty: q.plateKg,
    },
    {
      product: "BTB 12*125 (FASTENER)",
      measurement: "piece",
      weightKg: 0,
      perKgPrice: 0,
      perPiecePrice: r.btb,
      qty: q.btb,
    },
    {
      product: "GI L BOLT",
      measurement: "kg",
      weightKg: 1,
      perKgPrice: r.boltPerKg,
      perPiecePrice: 0,
      qty: q.boltKg,
    },
    {
      product: "NUT BOLT / GI BNW",
      measurement: "kg",
      weightKg: 1,
      perKgPrice: r.nutPerKg,
      perPiecePrice: 0,
      qty: q.nutKg,
    },
    {
      product: "LOKFIX S",
      measurement: "piece",
      weightKg: 0,
      perKgPrice: 0,
      perPiecePrice: r.lok,
      qty: q.lok,
    },
  ]
}

/** Accessories / meter / others from PI Quotation 236 (1PH) and scaled variants. */
function earthingAndMisc(
  phase: "1-Phase" | "3-Phase",
  otherSetRate: number,
  opts?: { exact5kw1ph?: boolean },
): {
  accessories: EstimatedAccessoryLine[]
  others: EstimatedOtherLine[]
  meters: EstimatedMeterLine[]
} {
  const exact = Boolean(opts?.exact5kw1ph)
  const acdb =
    phase === "1-Phase"
      ? { product: "ACDB 1PHASE 2 POLE", price: 875, qty: 1 }
      : { product: "ACDB 3PHASE 4 POLE", price: 2200, qty: 1 }
  const dcdb = {
    product: "DCDB 1 IN 1OUT 600VOLT SPD 25AMP FUSE",
    price: 850,
    qty: 1,
  }

  return {
    meters: [
      {
        phases: phase,
        price: phase === "1-Phase" ? 1800 : 2910,
        qty: 1,
        label: phase === "1-Phase" ? "SOLAR METER 1 PHASE" : "SOLAR METER 3 PHASE",
      },
    ],
    accessories: [
      { product: "EARTHING ROD 1 MTR", price: 185, qty: exact || phase === "1-Phase" ? 3 : 3 },
      { product: "14MM X 1MTR LA THREAD", price: 255, qty: exact ? 1 : phase === "1-Phase" ? 1 : 3 },
      {
        product: "EARTHING BACK FILL COMPOUND",
        price: 115,
        qty: exact ? 1 : phase === "1-Phase" ? 1 : 3,
      },
      acdb,
      dcdb,
      { product: "CABLE TIE", price: 115, qty: 1 },
      // PI: INLINE PIPE/DRIP PIPE 16MM — ₹7 / MTR
      { product: "INLINE PIPE", price: 7, qty: exact ? 15 : phase === "1-Phase" ? 15 : 20 },
      { product: "PVC CABLE CHANNEL", price: 80, qty: 1 },
      { product: "PVC SADDLE", price: 75, qty: 1 },
      { product: "SOLAR CONNECTOR MC4", price: 19, qty: exact ? 4 : phase === "1-Phase" ? 4 : 8 },
    ],
    others: [{ product: "Other Item's", price: otherSetRate, qty: 1 }],
  }
}

function cableLines(
  phase: "1-Phase" | "3-Phase",
  variant: "exact5kw1ph" | "scaled" = "scaled",
  metersScale = 1,
): EstimatedCableLine[] {
  if (phase === "1-Phase" && variant === "exact5kw1ph") {
    // Quotation 236 cable lines
    return [
      { mmThickness: 4, perMeterPrice: 51, meters: 15, label: "DC CABLE 1CX4 SQMM" },
      { mmThickness: 6, perMeterPrice: 73, meters: 5, label: "2C*6 SQMM AI ARMD CABLE" },
      { mmThickness: 2.5, perMeterPrice: 36.5, meters: 20, label: "1C*2.5 SQMM COPPER FLEXIBLE" },
    ]
  }
  if (phase === "1-Phase") {
    return [
      {
        mmThickness: 4,
        perMeterPrice: 51,
        meters: Math.round(15 * metersScale),
        label: "DC CABLE 1CX4 SQMM",
      },
      {
        mmThickness: 6,
        perMeterPrice: 73,
        meters: Math.round(5 * metersScale),
        label: "2C*6 SQMM AI ARMD CABLE",
      },
      {
        mmThickness: 2.5,
        perMeterPrice: 36.5,
        meters: Math.round(20 * metersScale),
        label: "1C*2.5 SQMM COPPER FLEXIBLE",
      },
    ]
  }
  return [
    {
      mmThickness: 4,
      perMeterPrice: 51,
      meters: Math.round(20 * metersScale),
      label: "DC CABLE 1CX4 SQMM",
    },
    {
      mmThickness: 10,
      perMeterPrice: 94,
      meters: Math.round(15 * metersScale),
      label: "4C*10 SQMM AI ARMD CABLE",
    },
    {
      mmThickness: 4,
      perMeterPrice: 45,
      meters: Math.round(10 * metersScale),
      label: "1C*4 SQMM FLEXIBLE",
    },
  ]
}

export const PROJECT_ESTIMATED_COST_SETS: Record<EstimatedCostSetId, EstimatedCostSetTemplate> = {
  "3kw-1ph": (() => {
    const misc = earthingAndMisc("1-Phase", 9500)
    return {
      id: "3kw-1ph",
      panels: [
        {
          contentType: "dcr",
          spec: "Topcon",
          watt: 610,
          unitRate: 15030,
          qty: 5,
          label: "SOLAR PANEL 610 WATT (DCR)",
        },
      ],
      inverters: [
        {
          kw: 3.6,
          phases: "1-Phase",
          singleString: "Single string",
          price: 22000,
          label: "3.6KWP-GTI-1PH",
        },
      ],
      structures: structureBom("small"),
      cables: cableLines("1-Phase", "scaled", 0.8),
      meters: misc.meters,
      accessories: misc.accessories,
      others: misc.others,
    }
  })(),
  /** Exact match to PI Quotation 236 — Buyer’s Ref 5KW 1PH */
  "5kw-1ph": (() => {
    const misc = earthingAndMisc("1-Phase", 13000, { exact5kw1ph: true })
    return {
      id: "5kw-1ph",
      panels: [
        {
          contentType: "dcr",
          spec: "Topcon",
          watt: 555,
          unitRate: 12265.5,
          qty: 9,
          label: "SOLAR PANEL 555 WATT (DCR)",
        },
      ],
      inverters: [
        {
          kw: 5.4,
          phases: "1-Phase",
          singleString: "Single string",
          price: 22435,
          label: "5.4KWP-GTI-1PH 1MPPT",
        },
      ],
      structures: structureBom("exact5kw1ph"),
      cables: cableLines("1-Phase", "exact5kw1ph"),
      meters: misc.meters,
      accessories: misc.accessories,
      others: misc.others,
    }
  })(),
  "5kw-3ph": (() => {
    const misc = earthingAndMisc("3-Phase", 14000)
    return {
      id: "5kw-3ph",
      panels: [
        {
          contentType: "dcr",
          spec: "Topcon",
          watt: 615,
          unitRate: 15100,
          qty: 9,
          label: "SOLAR PANEL 615W (DCR)",
        },
      ],
      inverters: [
        {
          kw: 5,
          phases: "3-Phase",
          singleString: "Single string",
          price: 32000,
          label: "5KWP-GTI-3PH",
        },
      ],
      structures: structureBom("mid"),
      cables: cableLines("3-Phase", "scaled", 1),
      meters: misc.meters,
      accessories: misc.accessories,
      others: misc.others,
    }
  })(),
  "6kw-3ph": (() => {
    const misc = earthingAndMisc("3-Phase", 14500)
    return {
      id: "6kw-3ph",
      panels: [
        {
          contentType: "dcr",
          spec: "Topcon",
          watt: 615,
          unitRate: 15100,
          qty: 10,
          label: "SOLAR PANEL 615W (DCR)",
        },
      ],
      inverters: [
        {
          kw: 8,
          phases: "3-Phase",
          singleString: "Single string",
          price: 38000,
          label: "8KWP-GTI-3PH",
        },
      ],
      structures: structureBom("mid"),
      cables: cableLines("3-Phase", "scaled", 1.1),
      meters: misc.meters,
      accessories: misc.accessories,
      others: misc.others,
    }
  })(),
  "10kw-3ph": (() => {
    const misc = earthingAndMisc("3-Phase", 22500)
    return {
      id: "10kw-3ph",
      panels: [
        {
          contentType: "dcr",
          spec: "Topcon",
          watt: 610,
          unitRate: 15030,
          qty: 5,
          label: "SOLAR PANEL 610 WATT (DCR)",
        },
        {
          contentType: "nonDcr",
          spec: "Topcon",
          watt: 620,
          unitRate: 8184,
          qty: 11,
          label: "SOLAR PANEL 620W (NDCR)",
        },
      ],
      inverters: [
        {
          kw: 10,
          phases: "3-Phase",
          singleString: "Multi string",
          price: 44731,
          label: "10KWP-GTI-3PH-2MPPT",
        },
      ],
      structures: structureBom("large"),
      cables: cableLines("3-Phase", "scaled", 1.4),
      meters: misc.meters,
      accessories: misc.accessories,
      others: misc.others,
    }
  })(),
}

export function getEstimatedCostSetTemplate(id: string): EstimatedCostSetTemplate | null {
  if (id in PROJECT_ESTIMATED_COST_SETS) {
    return PROJECT_ESTIMATED_COST_SETS[id as EstimatedCostSetId]
  }
  return null
}
