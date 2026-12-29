"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Calculator, Download, PackagePlus, RefreshCw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import {
  INVERTER_PHASE_OPTIONS,
  INVERTER_STRING_OPTIONS,
  PANEL_CONTENT_TYPES,
  PANEL_CONTENT_TYPE_LABELS,
  PANEL_SPEC_OPTIONS,
  STRUCTURE_MEASUREMENT_LABELS,
  STRUCTURE_MEASUREMENT_OPTIONS,
  clearCatalogComponentPricingCache,
  emptyCatalogComponentPricing,
  loadCatalogComponentPricing,
  normalizeCatalogComponentPricing,
  panelBrandSelectOptions,
  saveCatalogComponentPricing,
  type CatalogBrandRow,
  type CatalogComponentKey,
  type CatalogComponentPricingData,
  type PanelContentType,
  type PanelSpec,
  type StructureMeasurement,
} from "@/lib/catalog-component-pricing"
import { api } from "@/lib/api"
import {
  DEFAULT_ESTIMATED_COST_SET_ID,
  PROJECT_ESTIMATED_COST_SET_OPTIONS,
  estimatedCostSetRowCount,
  getEstimatedCostSetTemplate,
  type EstimatedCostSetId,
} from "@/lib/project-estimated-cost-sets"
import type jsPDF from "jspdf"
import { loadPdfLibs } from "@/lib/load-pdf"

const PANEL_BIFACIAL_WATT_BELOW = 580
/** Panel & Inverter → 5%; Structure/Cable/Meter/Accessories → 18%; Other → 0%. */
const GST_RATE_BY_CATEGORY: Record<string, number> = {
  Panel: 5,
  Inverter: 5,
  Structure: 18,
  Cable: 18,
  Meter: 18,
  Accessories: 18,
  Other: 0,
}

function gstRateForCategory(category: string): number {
  return GST_RATE_BY_CATEGORY[category] ?? 18
}

type PanelRow = {
  id: string
  brand: string
  product: string
  contentType: PanelContentType
  spec: PanelSpec
  watt: number
  perWatt: number
  qty: number
}

type InverterRow = {
  id: string
  brand: string
  product: string
  kw: number
  phases: string
  singleString: string
  price: number
}

type StructureRow = {
  id: string
  brand: string
  product: string
  measurement: StructureMeasurement
  weightKg: number
  perKgPrice: number
  perPiecePrice: number
  qty: number
}

type CableRow = {
  id: string
  brand: string
  product: string
  mmThickness: number
  perMeterPrice: number
  meters: number
}

type MeterRow = {
  id: string
  brand: string
  product: string
  phases: string
  price: number
  qty: number
}

type AccessoryRow = {
  id: string
  brand: string
  product: string
  price: number
  qty: number
}

type OtherRow = {
  id: string
  product: string
  price: number
  qty: number
}

type FlatLine = {
  id: string
  category: string
  detail: string
  qty: number
  unitPrice: number
  amount: number
}

function inr(n: number): string {
  return `₹${(Number(n) || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  })}`
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100
}

function newId(): string {
  return `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function defaultPanelSpec(watt: number): PanelSpec {
  return watt > 0 && watt < PANEL_BIFACIAL_WATT_BELOW ? "Bifacial" : "Topcon"
}

function brandNames(data: CatalogComponentPricingData, key: CatalogComponentKey): string[] {
  return panelBrandSelectOptions(
    (data.categories[key]?.brands || [])
      .map((b) => b.name.trim())
      .filter((n) => n && n !== "Unbranded"),
    [],
  )
}

function matchBrandName(options: string[], wanted?: string): string {
  const want = String(wanted || "").trim()
  if (!want) return ""
  const lower = want.toLowerCase()
  return (
    options.find((name) => name.toLowerCase() === lower) ||
    options.find(
      (name) =>
        name.toLowerCase().includes(lower) || lower.includes(name.toLowerCase()),
    ) ||
    want
  )
}

function allCategoryRows(
  data: CatalogComponentPricingData,
  key: CatalogComponentKey,
): CatalogBrandRow[] {
  const out: CatalogBrandRow[] = []
  for (const bucket of data.categories[key]?.brands || []) {
    for (const row of bucket.rows || []) {
      out.push({ ...row, brand: (row.brand || bucket.name || "").trim() || undefined })
    }
  }
  return out
}

function rowsForBrand(
  data: CatalogComponentPricingData,
  key: CatalogComponentKey,
  brand: string,
): CatalogBrandRow[] {
  const want = brand.trim().toLowerCase()
  const all = allCategoryRows(data, key)
  if (!want || want === "unbranded") return all
  const matched = all.filter((row) => {
    const rowBrand = String(row.brand || "").trim().toLowerCase()
    return rowBrand === want
  })
  return matched.length > 0 ? matched : all
}

function pdfText(value: unknown): string {
  return String(value ?? "")
    .replace(/₹/g, "Rs ")
    .replace(/[·•]/g, " - ")
    .replace(/[×✕✖]/g, "x")
    .replace(/[—–−]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
}

export function AdminProjectEstimatedCost() {
  const [pricing, setPricing] = useState<CatalogComponentPricingData>(() =>
    emptyCatalogComponentPricing(),
  )
  const [openSections, setOpenSections] = useState<string[]>([
    "panel",
    "inverter",
    "structure",
    "cable",
    "meter",
    "accessories",
    "other",
  ])
  const [selectedSetId, setSelectedSetId] = useState<EstimatedCostSetId | "">(
    DEFAULT_ESTIMATED_COST_SET_ID,
  )
  const prefilledFromPricing = useRef(false)
  const userEditedRows = useRef(false)

  const [panelRows, setPanelRows] = useState<PanelRow[]>([])
  const [inverterRows, setInverterRows] = useState<InverterRow[]>([])
  const [structureRows, setStructureRows] = useState<StructureRow[]>([])
  const [cableRows, setCableRows] = useState<CableRow[]>([])
  const [meterRows, setMeterRows] = useState<MeterRow[]>([])
  const [accessoryRows, setAccessoryRows] = useState<AccessoryRow[]>([])
  const [otherRows, setOtherRows] = useState<OtherRow[]>([])

  const panelBrands = useMemo(() => brandNames(pricing, "panel"), [pricing])
  const inverterBrands = useMemo(() => brandNames(pricing, "inverter"), [pricing])
  const cableBrands = useMemo(() => brandNames(pricing, "cable"), [pricing])
  const meterBrands = useMemo(() => brandNames(pricing, "meter"), [pricing])

  const reloadPricing = useCallback(async () => {
    const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"
    if (!useApi) {
    setPricing(loadCatalogComponentPricing())
      return
    }
    try {
      const res = await api.quotations.getCatalogComponentPricing()
      const normalized = normalizeCatalogComponentPricing(res)
      saveCatalogComponentPricing(normalized)
      setPricing(normalized)
    } catch {
      clearCatalogComponentPricingCache()
      setPricing(emptyCatalogComponentPricing())
    }
  }, [])

  useEffect(() => {
    void reloadPricing()
  }, [reloadPricing])

  const panelAmount = (row: PanelRow) =>
    round2(Math.max(1, row.qty || 1) * round2((row.watt || 0) * (row.perWatt || 0)))
  const inverterAmount = (row: InverterRow) => round2(row.price || 0)
  const structureUnit = (row: StructureRow) =>
    row.measurement === "piece"
      ? round2(row.perPiecePrice || 0)
      : round2((row.weightKg || 0) * (row.perKgPrice || 0))
  const structureAmount = (row: StructureRow) => {
    const qty = Number(row.qty) || 0
    return round2((qty > 0 ? qty : 1) * structureUnit(row))
  }
  const cableAmount = (row: CableRow) =>
    round2(Math.max(0, row.meters || 0) * (row.perMeterPrice || 0))
  const meterAmount = (row: MeterRow) =>
    round2(Math.max(1, row.qty || 1) * (row.price || 0))
  const accessoryAmount = (row: AccessoryRow) =>
    round2(Math.max(1, row.qty || 1) * (row.price || 0))
  const otherAmount = (row: OtherRow) =>
    round2(Math.max(1, row.qty || 1) * (row.price || 0))

  const flatLines: FlatLine[] = useMemo(() => {
    const out: FlatLine[] = []
    for (const row of panelRows) {
      const unit = round2((row.watt || 0) * (row.perWatt || 0))
      out.push({
        id: row.id,
        category: "Panel",
        detail: `${row.product || row.brand || "—"} · ${PANEL_CONTENT_TYPE_LABELS[row.contentType]} · ${row.spec} · ${row.watt}W · ${inr(row.perWatt)}/W`,
        qty: Math.max(1, row.qty || 1),
        unitPrice: unit,
        amount: panelAmount(row),
      })
    }
    for (const row of inverterRows) {
      out.push({
        id: row.id,
        category: "Inverter",
        detail: `${row.product || row.brand || "—"} · ${row.kw} kW · ${row.phases} · ${row.singleString}`,
        qty: 1,
        unitPrice: round2(row.price || 0),
        amount: inverterAmount(row),
      })
    }
    for (const row of structureRows) {
      const unit = structureUnit(row)
      const detail =
        row.measurement === "piece"
          ? `${row.product || "Structure"} · Piece`
          : `${row.product || "Structure"} · Kg · ${row.weightKg}kg x ${inr(row.perKgPrice)}`
      out.push({
        id: row.id,
        category: "Structure",
        detail,
        qty: Number(row.qty) > 0 ? Number(row.qty) : 1,
        unitPrice: unit,
        amount: structureAmount(row),
      })
    }
    for (const row of cableRows) {
      out.push({
        id: row.id,
        category: "Cable",
        detail: `${row.product || row.brand || "—"} · ${row.mmThickness} mm · ${inr(row.perMeterPrice)}/m`,
        qty: Math.max(0, row.meters || 0),
        unitPrice: round2(row.perMeterPrice || 0),
        amount: cableAmount(row),
      })
    }
    for (const row of meterRows) {
      out.push({
        id: row.id,
        category: "Meter",
        detail: `${row.product || row.brand || "—"} · ${row.phases}`,
        qty: Math.max(1, row.qty || 1),
        unitPrice: round2(row.price || 0),
        amount: meterAmount(row),
      })
    }
    for (const row of accessoryRows) {
      out.push({
        id: row.id,
        category: "Accessories",
        detail: row.product || "—",
        qty: Math.max(1, row.qty || 1),
        unitPrice: round2(row.price || 0),
        amount: accessoryAmount(row),
      })
    }
    for (const row of otherRows) {
      out.push({
        id: row.id,
        category: "Other",
        detail: row.product || "—",
        qty: Math.max(1, row.qty || 1),
        unitPrice: round2(row.price || 0),
        amount: otherAmount(row),
      })
    }
    return out
  }, [
    panelRows,
    inverterRows,
    structureRows,
    cableRows,
    meterRows,
    accessoryRows,
    otherRows,
  ])

  const taxSummary = useMemo(() => {
    let subtotal = 0
    let gst5 = 0
    let gst18 = 0
    let otherExempt = 0
    for (const line of flatLines) {
      const amount = Number(line.amount) || 0
      subtotal += amount
      const rate = gstRateForCategory(line.category)
      if (rate === 5) gst5 += amount * 0.05
      else if (rate === 18) gst18 += amount * 0.18
      else otherExempt += amount
    }
    const gstAmount = round2(gst5 + gst18)
    return {
      subtotal: round2(subtotal),
      gst5: round2(gst5),
      gst18: round2(gst18),
      otherExempt: round2(otherExempt),
      gstAmount,
      grandTotal: round2(subtotal + gstAmount),
    }
  }, [flatLines])

  const { subtotal, gst5, gst18, otherExempt, gstAmount, grandTotal } = taxSummary

  const sectionTotal = (category: string) =>
    round2(flatLines.filter((l) => l.category === category).reduce((s, l) => s + l.amount, 0))

  const fillPanelFromPriceSet = (brand: string, contentType: PanelContentType, spec: PanelSpec) => {
    const rows = rowsForBrand(pricing, "panel", brand)
    const match =
      rows.find(
        (r) =>
          (r.contentType || "dcr") === contentType &&
          String(r.spec || "").toLowerCase() === spec.toLowerCase(),
      ) ||
      rows.find((r) => (r.contentType || "dcr") === contentType) ||
      rows[0]
    return Number(match?.perWattPrice) || 0
  }

  const fillInverterPrice = (brand: string, kw: number, phases: string, singleString: string) => {
    const rows = rowsForBrand(pricing, "inverter", brand)
    const match =
      rows.find(
        (r) =>
          Number(r.kw) === Number(kw) &&
          (r.phases || "") === phases &&
          (r.singleString || "") === singleString,
      ) ||
      rows.find((r) => Number(r.kw) === Number(kw) && (r.phases || "") === phases) ||
      rows.find((r) => Number(r.kw) === Number(kw)) ||
      rows[0]
    return Number(match?.price) || 0
  }

  const fillStructure = (brand: string, product: string) => {
    const rows = rowsForBrand(pricing, "structure", brand)
    const want = product.trim()
    const exact = want
      ? rows.find(
          (r) =>
            String(r.product || r.spec || "").toLowerCase() === want.toLowerCase(),
        )
      : undefined
    // Prefer exact product match; do not fall back to an unrelated Price-set row when prefilling a set line.
    const match = exact || (want ? undefined : rows[0])
    if (!match) {
      if (!want) return null
      return {
        product: want,
        measurement: "piece" as StructureMeasurement,
        weightKg: 0,
        perKgPrice: 0,
        perPiecePrice: 0,
      }
    }
    return {
      product: String(match.product || match.spec || product || ""),
      measurement: (match.measurement === "piece" ? "piece" : "kg") as StructureMeasurement,
      weightKg: Number(match.quantity ?? match.weightKg) || 0,
      perKgPrice: Number(match.perKgPrice) || 0,
      perPiecePrice: Number(match.perPiecePrice) || 0,
    }
  }

  const fillCable = (brand: string, mm: number) => {
    const rows = rowsForBrand(pricing, "cable", brand)
    const match = rows.find((r) => Number(r.mmThickness) === Number(mm)) || rows[0]
    return {
      mmThickness: Number(match?.mmThickness ?? mm) || mm,
      perMeterPrice: Number(match?.perMeterPrice ?? match?.unitPrice ?? match?.price) || 0,
    }
  }

  const fillMeter = (brand: string, phases: string) => {
    const rows = rowsForBrand(pricing, "meter", brand)
    const match = rows.find((r) => (r.phases || "") === phases) || rows[0]
    return Number(match?.perPiecePrice ?? match?.price ?? match?.unitPrice) || 0
  }

  const fillAccessory = (brand: string, product: string) => {
    const rows = rowsForBrand(pricing, "accessories", brand)
    const want = product.trim()
    const exact = want
      ? rows.find(
          (r) =>
            String(r.product || r.spec || "").toLowerCase() === want.toLowerCase(),
        )
      : undefined
    const match = exact || (want ? undefined : rows[0])
    return {
      product: String(match?.product || match?.spec || want || ""),
      price: Number(match?.perPiecePrice ?? match?.price ?? match?.unitPrice) || 0,
    }
  }

  /** Prefill every product row needed for a PI-style system set (3KW 1PH, 5KW 3PH, …). */
  const applyEstimatedCostSet = (setId: EstimatedCostSetId) => {
    const template = getEstimatedCostSetTemplate(setId)
    if (!template) return

    setPanelRows(
      template.panels.map((line) => {
        const brand = matchBrandName(panelBrands, line.brand)
        const fromSet = fillPanelFromPriceSet(brand, line.contentType, line.spec)
        const perWatt =
          fromSet > 0
            ? fromSet
            : line.watt > 0
              ? round2(line.unitRate / line.watt)
              : 0
        return {
          id: newId(),
          brand,
          product: line.label || "",
          contentType: line.contentType,
          spec: line.spec,
          watt: line.watt,
          perWatt,
          qty: line.qty,
        }
      }),
    )

    setInverterRows(
      template.inverters.map((line) => {
        const brand = matchBrandName(inverterBrands, line.brand)
        const fromSet = fillInverterPrice(brand, line.kw, line.phases, line.singleString)
        return {
          id: newId(),
          brand,
          product: line.label || "",
          kw: line.kw,
          phases: line.phases,
          singleString: line.singleString,
          price: fromSet > 0 ? fromSet : line.price,
        }
      }),
    )

    setStructureRows(
      template.structures.map((line) => {
        const filled = fillStructure("", line.product)
        const fromSetPiece = Number(filled?.perPiecePrice) || 0
        const fromSetKg = Number(filled?.perKgPrice) || 0
        return {
          id: newId(),
          brand: "",
          product: line.product,
          measurement: line.measurement,
          weightKg: line.weightKg,
          perKgPrice: fromSetKg > 0 ? fromSetKg : line.perKgPrice,
          perPiecePrice: fromSetPiece > 0 ? fromSetPiece : line.perPiecePrice,
          qty: line.qty,
        }
      }),
    )

    setCableRows(
      template.cables.map((line) => {
        const brand = matchBrandName(cableBrands, line.brand)
        const filled = fillCable(brand, line.mmThickness)
        const sameMm = Number(filled.mmThickness) === Number(line.mmThickness)
        return {
          id: newId(),
          brand,
          product: line.label || "",
          mmThickness: line.mmThickness,
          perMeterPrice:
            sameMm && filled.perMeterPrice > 0 ? filled.perMeterPrice : line.perMeterPrice,
          meters: line.meters,
        }
      }),
    )

    setMeterRows(
      template.meters.map((line) => {
        const brand = matchBrandName(meterBrands, line.brand)
        const fromSet = fillMeter(brand, line.phases)
        return {
          id: newId(),
          brand,
          product: line.label || "",
          phases: line.phases,
          price: fromSet > 0 ? fromSet : line.price,
          qty: line.qty,
        }
      }),
    )

    setAccessoryRows(
      template.accessories.map((line) => {
        const filled = fillAccessory("", line.product)
        const fromSet = Number(filled.price) || 0
        return {
          id: newId(),
          brand: "",
          product: line.product,
          price: fromSet > 0 ? fromSet : line.price,
          qty: line.qty,
        }
      }),
    )

    setOtherRows(
      template.others.map((line) => ({
        id: newId(),
        product: line.product,
        price: line.price,
        qty: line.qty,
      })),
    )

    setOpenSections([
      "panel",
      "inverter",
      "structure",
      "cable",
      "meter",
      "accessories",
      "other",
    ])
    setSelectedSetId(setId)
    userEditedRows.current = false
  }

  useEffect(() => {
    if (userEditedRows.current) return
    applyEstimatedCostSet(selectedSetId || DEFAULT_ESTIMATED_COST_SET_ID)
    prefilledFromPricing.current = true
    // Re-apply the selected set when Price set brands/rates arrive, unless the user has edited rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricing])

  /** Append a blank editable row (keeps any rows already loaded from a System set). */
  const addPanelRow = () => {
    userEditedRows.current = true
    const contentType: PanelContentType = "dcr"
    const watt = 550
    const spec = defaultPanelSpec(watt)
    setPanelRows((prev) => [
      ...prev,
      {
        id: newId(),
        brand: "",
        product: "",
        contentType,
        spec,
        watt,
        perWatt: 0,
        qty: 1,
      },
    ])
    setOpenSections((prev) => (prev.includes("panel") ? prev : [...prev, "panel"]))
  }

  const addInverterRow = () => {
    userEditedRows.current = true
    setInverterRows((prev) => [
      ...prev,
      {
        id: newId(),
        brand: "",
        product: "",
        kw: 5,
        phases: "1-Phase",
        singleString: "Single string",
        price: 0,
      },
    ])
    setOpenSections((prev) => (prev.includes("inverter") ? prev : [...prev, "inverter"]))
  }

  const addStructureRow = () => {
    userEditedRows.current = true
    setStructureRows((prev) => [
      ...prev,
      {
        id: newId(),
        brand: "",
        product: "",
        measurement: "piece",
        weightKg: 0,
        perKgPrice: 0,
        perPiecePrice: 0,
        qty: 1,
      },
    ])
    setOpenSections((prev) => (prev.includes("structure") ? prev : [...prev, "structure"]))
  }

  const addCableRow = () => {
    userEditedRows.current = true
    setCableRows((prev) => [
      ...prev,
      {
        id: newId(),
        brand: "",
        product: "",
        mmThickness: 4,
        perMeterPrice: 0,
        meters: 0,
      },
    ])
    setOpenSections((prev) => (prev.includes("cable") ? prev : [...prev, "cable"]))
  }

  const addMeterRow = () => {
    userEditedRows.current = true
    setMeterRows((prev) => [
      ...prev,
      {
        id: newId(),
        brand: "",
        product: "",
        phases: "1-Phase",
        price: 0,
        qty: 1,
      },
    ])
    setOpenSections((prev) => (prev.includes("meter") ? prev : [...prev, "meter"]))
  }

  const addAccessoryRow = () => {
    userEditedRows.current = true
    setAccessoryRows((prev) => [
      ...prev,
      {
        id: newId(),
        brand: "",
        product: "",
        price: 0,
        qty: 1,
      },
    ])
    setOpenSections((prev) => (prev.includes("accessories") ? prev : [...prev, "accessories"]))
  }

  const addOtherRow = () => {
    userEditedRows.current = true
    setOtherRows((prev) => [...prev, { id: newId(), product: "", price: 0, qty: 1 }])
    setOpenSections((prev) => (prev.includes("other") ? prev : [...prev, "other"]))
  }

  const structureProductsFor = () =>
    Array.from(
      new Set(
        allCategoryRows(pricing, "structure")
          .map((r) => String(r.product || r.spec || "").trim())
          .filter(Boolean),
      ),
    )

  const accessoryProductsFor = () =>
    Array.from(
      new Set(
        allCategoryRows(pricing, "accessories")
          .map((r) => String(r.product || r.spec || "").trim())
          .filter(Boolean),
      ),
    )

  const downloadPdf = async () => {
    const libs = await loadPdfLibs()
    const autoTable = libs.autoTable
    const doc = new libs.jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
    const marginX = 10
    const pageWidth = doc.internal.pageSize.getWidth()
    const pageHeight = doc.internal.pageSize.getHeight()
    const tableFont = "helvetica" as const
    // Compact sizing so a full BOM + GST footer stays on one A4 page.
    const bodySize = 7
    const headSize = 7.5

    doc.setFont(tableFont, "bold")
    doc.setFontSize(12)
    doc.setTextColor(6, 78, 59)
    doc.text(pdfText("CHAIRBORD SOLAR"), marginX, 12)
    doc.setFontSize(9)
    doc.setTextColor(15, 23, 42)
    doc.text(pdfText("Project Estimated Cost"), marginX, 17.5)
    doc.setFont(tableFont, "normal")
    doc.setFontSize(7)
    doc.setTextColor(100, 116, 139)
    doc.text(pdfText(`Generated ${new Date().toLocaleString("en-IN")}`), marginX, 22)

    let lastCategory = ""
    const body =
      flatLines.length > 0
        ? flatLines.map((row) => {
            const category = row.category === lastCategory ? "" : row.category
            lastCategory = row.category
            return [
              pdfText(category),
              pdfText(row.detail),
              pdfText(row.qty),
              pdfText(row.unitPrice.toLocaleString("en-IN")),
              pdfText(row.amount.toLocaleString("en-IN")),
            ]
          })
        : [[pdfText("-"), pdfText("No lines"), pdfText("-"), pdfText("-"), pdfText("-")]]

    autoTable(doc, {
      startY: 24,
      head: [
        [
          pdfText("Category"),
          pdfText("Detail"),
          pdfText("Qty"),
          pdfText("Unit (Rs)"),
          pdfText("Amount (Rs)"),
        ],
      ],
      body,
      foot: [
        ["", "", "", pdfText("Subtotal"), pdfText(subtotal.toLocaleString("en-IN"))],
        ["", "", "", pdfText("GST 5% (Panel/Inverter)"), pdfText(gst5.toLocaleString("en-IN"))],
        ["", "", "", pdfText("GST 18% (rest)"), pdfText(gst18.toLocaleString("en-IN"))],
        ["", "", "", pdfText("Other (no GST)"), pdfText(otherExempt.toLocaleString("en-IN"))],
        ["", "", "", pdfText("Total GST"), pdfText(gstAmount.toLocaleString("en-IN"))],
        ["", "", "", pdfText("Final amount"), pdfText(grandTotal.toLocaleString("en-IN"))],
      ],
      showHead: "firstPage",
      showFoot: "lastPage",
      styles: {
        font: tableFont,
        fontStyle: "normal",
        fontSize: bodySize,
        cellPadding: { top: 0.9, right: 1.2, bottom: 0.9, left: 1.2 },
        textColor: [15, 23, 42],
        valign: "middle",
        overflow: "linebreak",
        lineWidth: 0.1,
      },
      headStyles: {
        font: tableFont,
        fontStyle: "bold",
        fontSize: headSize,
        fillColor: [13, 148, 136],
        textColor: 255,
        cellPadding: { top: 1.1, right: 1.2, bottom: 1.1, left: 1.2 },
      },
      bodyStyles: {
        font: tableFont,
        fontStyle: "normal",
        fontSize: bodySize,
        textColor: [15, 23, 42],
      },
      footStyles: {
        font: tableFont,
        fontStyle: "bold",
        fontSize: bodySize,
        fillColor: [240, 253, 250],
        textColor: [19, 78, 74],
        cellPadding: { top: 0.9, right: 1.2, bottom: 0.9, left: 1.2 },
      },
      columnStyles: {
        0: { font: tableFont, fontStyle: "bold", fontSize: bodySize, cellWidth: 22 },
        1: { font: tableFont, fontStyle: "normal", fontSize: bodySize, cellWidth: "auto" },
        2: {
          font: tableFont,
          fontStyle: "normal",
          fontSize: bodySize,
          halign: "right",
          cellWidth: 16,
        },
        3: {
          font: tableFont,
          fontStyle: "normal",
          fontSize: bodySize,
          halign: "right",
          cellWidth: 26,
        },
        4: {
          font: tableFont,
          fontStyle: "normal",
          fontSize: bodySize,
          halign: "right",
          cellWidth: 28,
        },
      },
      margin: { left: marginX, right: marginX, top: 10, bottom: 12 },
      tableWidth: "auto",
    })

    const last = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable
    const y = Math.min((last?.finalY || 40) + 5, pageHeight - 8)
    doc.setFont(tableFont, "normal")
    doc.setFontSize(6.5)
    doc.setTextColor(148, 163, 184)
    doc.text(pdfText("Chairbord Solar - Project estimated cost"), marginX, y)
    doc.text(pdfText("Page 1"), pageWidth - marginX, y, { align: "right" })
    doc.save(`project-estimated-cost-${Date.now()}.pdf`)
  }

  return (
    <div className="space-y-1.5">
      <div className="overflow-hidden rounded-xl border border-teal-200/80 bg-white shadow-sm">
        <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-emerald-400 to-cyan-400" />
        <div className="flex flex-wrap items-center gap-2 border-b border-teal-100/80 bg-gradient-to-r from-teal-50/50 via-white to-emerald-50/30 px-2.5 py-1.5">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-sm">
            <Calculator className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] font-semibold leading-tight tracking-tight text-teal-950">
              Project Estimated Cost
            </h2>
            <p className="text-[10px] leading-tight text-teal-900/60">
              {selectedSetId
                ? `${PROJECT_ESTIMATED_COST_SET_OPTIONS.find((o) => o.id === selectedSetId)?.orderRef} · ${estimatedCostSetRowCount(selectedSetId)} rows · GST 5%/18%`
                : "Load a set or build BOM · GST 5% panel/inverter · 18% rest"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 shrink-0">
            <Select
              value={selectedSetId || undefined}
              onValueChange={(value) => applyEstimatedCostSet(value as EstimatedCostSetId)}
            >
              <SelectTrigger className="h-7 w-[9.5rem] border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
                <SelectValue placeholder="System set…" />
              </SelectTrigger>
              <SelectContent>
                {PROJECT_ESTIMATED_COST_SET_OPTIONS.map((opt) => (
                  <SelectItem key={opt.id} value={opt.id}>
                    {opt.label}
                    <span className="ml-1 text-[10px] text-muted-foreground">({opt.orderRef})</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              className="h-7 bg-gradient-to-r from-orange-500 to-amber-500 px-2.5 text-[11px] font-semibold text-white shadow-sm hover:from-orange-600 hover:to-amber-600"
              disabled={!selectedSetId}
              onClick={() => {
                if (selectedSetId) applyEstimatedCostSet(selectedSetId)
              }}
            >
              Load set
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 border-teal-200/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-50"
              onClick={reloadPricing}
            >
              <RefreshCw className="size-3" />
              Refresh
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 border-teal-200/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-50"
              onClick={downloadPdf}
              disabled={flatLines.length === 0}
            >
              <Download className="size-3" />
              PDF
            </Button>
          </div>
        </div>
      </div>

      <div
        className="space-y-1.5"
        onPointerDownCapture={() => {
          userEditedRows.current = true
        }}
      >
      <div className="overflow-hidden rounded-xl border border-teal-200/70 bg-white px-2 shadow-sm sm:px-2.5">
        <Accordion type="multiple" value={openSections} onValueChange={setOpenSections}>
          {/* Panel */}
          <AccordionItem value="panel">
            <AccordionTrigger className="py-2 text-[13px] font-semibold text-teal-950 hover:no-underline">
              Panel
              <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                · {panelRows.length} row{panelRows.length === 1 ? "" : "s"} ·{" "}
                {inr(sectionTotal("Panel"))}
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-2">
              <div className="space-y-1.5">
                {panelRows.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No rows — Add row.</p>
                ) : (
                  panelRows.map((row) => (
                    <div
                      key={row.id}
                      className="rounded-lg border border-teal-100/80 bg-gradient-to-b from-white to-teal-50/30 p-1.5"
                    >
                      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7">
                        <Field label="Product">
                          <Input
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.product}
                            onChange={(e) =>
                              setPanelRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, product: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder="Product"
                          />
                        </Field>
                        <Field label="Brand">
                          <BrandSelect
                            value={row.brand}
                            options={panelBrands}
                            onChange={(brand) =>
                              setPanelRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        brand,
                                        perWatt: fillPanelFromPriceSet(
                                          brand,
                                          r.contentType,
                                          r.spec,
                                        ),
                                      }
                                    : r,
                                ),
                              )
                            }
                          />
                        </Field>
                        <Field label="Type">
                          <Select
                            value={row.contentType}
                            onValueChange={(v) => {
                              const contentType = v as PanelContentType
                              setPanelRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        contentType,
                                        perWatt: fillPanelFromPriceSet(
                                          r.brand,
                                          contentType,
                                          r.spec,
                                        ),
                                      }
                                    : r,
                                ),
                              )
                            }}
                          >
                            <SelectTrigger className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {PANEL_CONTENT_TYPES.map((key) => (
                                <SelectItem key={key} value={key}>
                                  {PANEL_CONTENT_TYPE_LABELS[key]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Spec">
                          <Select
                            value={row.spec}
                            onValueChange={(v) => {
                              const spec = v as PanelSpec
                              setPanelRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        spec,
                                        perWatt: fillPanelFromPriceSet(
                                          r.brand,
                                          r.contentType,
                                          spec,
                                        ),
                                      }
                                    : r,
                                ),
                              )
                            }}
                          >
                            <SelectTrigger className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {PANEL_SPEC_OPTIONS.map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Watt">
              <Input
                type="number"
                min={0}
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.watt || ""}
                            onChange={(e) => {
                              const watt = Number(e.target.value) || 0
                              setPanelRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, watt, spec: defaultPanelSpec(watt) }
                                    : r,
                                ),
                              )
                            }}
                          />
                        </Field>
                        <Field label="Per watt (₹)">
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            className="h-7 border-teal-200/70 bg-muted/40 px-2 text-[11px] shadow-none"
                            value={row.perWatt || ""}
                            onChange={(e) => {
                              const perWatt = Number(e.target.value) || 0
                              setPanelRows((prev) =>
                                prev.map((r) => (r.id === row.id ? { ...r, perWatt } : r)),
                              )
                            }}
                          />
                        </Field>
                        <Field label="Qty">
              <Input
                type="number"
                min={1}
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.qty || ""}
                            onChange={(e) => {
                              const qty = Number(e.target.value) || 0
                              setPanelRows((prev) =>
                                prev.map((r) => (r.id === row.id ? { ...r, qty } : r)),
                              )
                            }}
                          />
                        </Field>
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[11px] font-semibold tabular-nums text-teal-800">
                            {inr(panelAmount(row))}
                          </p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                            onClick={() =>
                              setPanelRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                            title="Delete row"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
            </div>
                      </div>
                    </div>
                  ))
                )}
                <div className="flex justify-end">
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 border-teal-200/80 bg-teal-50/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-100" onClick={addPanelRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Inverter */}
          <AccordionItem value="inverter">
            <AccordionTrigger className="py-2 text-[13px] font-semibold text-teal-950 hover:no-underline">
              Inverter
              <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                · {inverterRows.length} row{inverterRows.length === 1 ? "" : "s"} ·{" "}
                {inr(sectionTotal("Inverter"))}
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-2">
              <div className="space-y-1.5">
                {inverterRows.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No rows — Add row.</p>
                ) : (
                  inverterRows.map((row) => (
                    <div
                      key={row.id}
                      className="rounded-lg border border-teal-100/80 bg-gradient-to-b from-white to-teal-50/30 p-1.5"
                    >
                      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                        <Field label="Product">
                          <Input
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.product}
                            onChange={(e) =>
                              setInverterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, product: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder="Product"
                          />
                        </Field>
                        <Field label="Brand">
                          <BrandSelect
                            value={row.brand}
                            options={inverterBrands}
                            onChange={(brand) =>
                              setInverterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        brand,
                                        price: fillInverterPrice(
                                          brand,
                                          r.kw,
                                          r.phases,
                                          r.singleString,
                                        ),
                                      }
                                    : r,
                                ),
                              )
                            }
                          />
                        </Field>
                        <Field label="kW">
              <Input
                type="number"
                min={0}
                            step="0.1"
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.kw || ""}
                            onChange={(e) => {
                              const kw = Number(e.target.value) || 0
                              setInverterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        kw,
                                        price: fillInverterPrice(
                                          r.brand,
                                          kw,
                                          r.phases,
                                          r.singleString,
                                        ),
                                      }
                                    : r,
                                ),
                              )
                            }}
                          />
                        </Field>
                        <Field label="Phases">
                          <Select
                            value={row.phases}
                            onValueChange={(phases) =>
                              setInverterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        phases,
                                        price: fillInverterPrice(
                                          r.brand,
                                          r.kw,
                                          phases,
                                          r.singleString,
                                        ),
                                      }
                                    : r,
                                ),
                              )
                            }
                          >
                            <SelectTrigger className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {INVERTER_PHASE_OPTIONS.map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="String">
                          <Select
                            value={row.singleString}
                            onValueChange={(singleString) =>
                              setInverterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        singleString,
                                        price: fillInverterPrice(
                                          r.brand,
                                          r.kw,
                                          r.phases,
                                          singleString,
                                        ),
                                      }
                                    : r,
                                ),
                              )
                            }
                          >
                            <SelectTrigger className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {INVERTER_STRING_OPTIONS.map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Price (₹)">
              <Input
                type="number"
                min={0}
                            step="0.01"
                            className="h-7 border-teal-200/70 bg-muted/40 px-2 text-[11px] shadow-none"
                            value={row.price || ""}
                            onChange={(e) => {
                              const price = Number(e.target.value) || 0
                              setInverterRows((prev) =>
                                prev.map((r) => (r.id === row.id ? { ...r, price } : r)),
                              )
                            }}
                          />
                        </Field>
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[11px] font-semibold tabular-nums text-teal-800">
                            {inr(inverterAmount(row))}
                          </p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                            onClick={() =>
                              setInverterRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
            </div>
                      </div>
                    </div>
                  ))
                )}
                <div className="flex justify-end">
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 border-teal-200/80 bg-teal-50/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-100" onClick={addInverterRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Structure */}
          <AccordionItem value="structure">
            <AccordionTrigger className="py-2 text-[13px] font-semibold text-teal-950 hover:no-underline">
              Structure
              <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                · {structureRows.length} row{structureRows.length === 1 ? "" : "s"} ·{" "}
                {inr(sectionTotal("Structure"))}
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-2">
              <div className="space-y-1.5">
                {structureRows.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No rows — Add row.</p>
                ) : (
                  structureRows.map((row) => {
                    const products = structureProductsFor()
                    const productOptions =
                      row.product && !products.includes(row.product)
                        ? [row.product, ...products]
                        : products
                    return (
                      <div
                        key={row.id}
                        className="rounded-lg border border-teal-100/80 bg-gradient-to-b from-white to-teal-50/30 p-1.5"
                      >
                        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                          <Field label="Product">
                            {productOptions.length > 0 ? (
                              <Select
                                value={row.product || undefined}
                                onValueChange={(product) => {
                                  const filled = fillStructure("", product)
                                  const fromSetPiece = Number(filled?.perPiecePrice) || 0
                                  const fromSetKg = Number(filled?.perKgPrice) || 0
                                  setStructureRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id
                                        ? {
                                            ...r,
                                            product,
                                            measurement: filled?.measurement || r.measurement,
                                            weightKg:
                                              Number(filled?.weightKg) > 0
                                                ? filled!.weightKg
                                                : r.weightKg,
                                            perKgPrice: fromSetKg > 0 ? fromSetKg : r.perKgPrice,
                                            perPiecePrice:
                                              fromSetPiece > 0 ? fromSetPiece : r.perPiecePrice,
                                          }
                                        : r,
                                    ),
                                  )
                                }}
                              >
                                <SelectTrigger className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
                                  <SelectValue placeholder="Product" />
                                </SelectTrigger>
                                <SelectContent>
                                  {productOptions.map((p) => (
                                    <SelectItem key={p} value={p}>
                                      {p}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <Input
                                className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                                value={row.product}
                                onChange={(e) =>
                                  setStructureRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id
                                        ? { ...r, product: e.target.value }
                                        : r,
                                    ),
                                  )
                                }
                              />
                            )}
                          </Field>
                          <Field label="Measurement">
                            <Select
                              value={row.measurement}
                              onValueChange={(v) =>
                                setStructureRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id
                                      ? { ...r, measurement: v as StructureMeasurement }
                                      : r,
                                  ),
                                )
                              }
                            >
                              <SelectTrigger className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {STRUCTURE_MEASUREMENT_OPTIONS.map((opt) => (
                                  <SelectItem key={opt} value={opt}>
                                    {STRUCTURE_MEASUREMENT_LABELS[opt]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </Field>
                          {row.measurement === "kg" ? (
                            <>
                              <Field label="Weight (kg)">
              <Input
                type="number"
                min={0}
                                  step="0.1"
                                  className="h-7 border-teal-200/70 bg-muted/40 px-2 text-[11px] shadow-none"
                                  value={row.weightKg || ""}
                                  onChange={(e) =>
                                    setStructureRows((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id
                                          ? {
                                              ...r,
                                              weightKg: Number(e.target.value) || 0,
                                            }
                                          : r,
                                      ),
                                    )
                                  }
                                />
                              </Field>
                              <Field label="Per kg (₹)">
              <Input
                type="number"
                min={0}
                                  step="0.01"
                                  className="h-7 border-teal-200/70 bg-muted/40 px-2 text-[11px] shadow-none"
                                  value={row.perKgPrice || ""}
                                  onChange={(e) =>
                                    setStructureRows((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id
                                          ? {
                                              ...r,
                                              perKgPrice: Number(e.target.value) || 0,
                                            }
                                          : r,
                                      ),
                                    )
                                  }
                                />
                              </Field>
                            </>
                          ) : (
                            <Field label="Amount (₹)">
                              <Input
                                type="number"
                                min={0}
                                step="0.01"
                                className="h-7 border-teal-200/70 bg-muted/40 px-2 text-[11px] shadow-none"
                                value={row.perPiecePrice || ""}
                                onChange={(e) =>
                                  setStructureRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id
                                        ? {
                                            ...r,
                                            perPiecePrice: Number(e.target.value) || 0,
                                          }
                                        : r,
                                    ),
                                  )
                                }
                              />
                            </Field>
                          )}
                          <Field label="Qty">
                            <Input
                              type="number"
                              min={1}
                              className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                              value={row.qty || ""}
                              onChange={(e) =>
                                setStructureRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id
                                      ? { ...r, qty: Number(e.target.value) || 0 }
                                      : r,
                                  ),
                                )
                              }
                            />
                          </Field>
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-[11px] font-semibold tabular-nums text-teal-800">
                              {inr(structureAmount(row))}
                            </p>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() =>
                                setStructureRows((prev) =>
                                  prev.filter((r) => r.id !== row.id),
                                )
                              }
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
            </div>
          </div>
                      </div>
                    )
                  })
                )}
                <div className="flex justify-end">
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 border-teal-200/80 bg-teal-50/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-100" onClick={addStructureRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Cable */}
          <AccordionItem value="cable">
            <AccordionTrigger className="py-2 text-[13px] font-semibold text-teal-950 hover:no-underline">
              Cable
              <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                · {cableRows.length} row{cableRows.length === 1 ? "" : "s"} ·{" "}
                {inr(sectionTotal("Cable"))}
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-2">
              <div className="space-y-1.5">
                {cableRows.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No rows — Add row.</p>
                ) : (
                  cableRows.map((row) => (
                    <div
                      key={row.id}
                      className="rounded-lg border border-teal-100/80 bg-gradient-to-b from-white to-teal-50/30 p-1.5"
                    >
                      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-5">
                        <Field label="Product">
                          <Input
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.product}
                            onChange={(e) =>
                              setCableRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, product: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder="Product"
                          />
                        </Field>
                        <Field label="Brand">
                          <BrandSelect
                            value={row.brand}
                            options={cableBrands}
                            onChange={(brand) => {
                              const filled = fillCable(brand, row.mmThickness)
                              setCableRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        brand,
                                        mmThickness: filled.mmThickness,
                                        perMeterPrice: filled.perMeterPrice,
                                      }
                                    : r,
                                ),
                              )
                            }}
                          />
                        </Field>
                        <Field label="mm">
                          <Input
                            type="number"
                            min={0}
                            step="0.1"
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.mmThickness || ""}
                            onChange={(e) => {
                              const mmThickness = Number(e.target.value) || 0
                              const filled = fillCable(row.brand, mmThickness)
                              setCableRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        mmThickness,
                                        perMeterPrice: filled.perMeterPrice,
                                      }
                                    : r,
                                ),
                              )
                            }}
                          />
                        </Field>
                        <Field label="Per meter (₹)">
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            className="h-7 border-teal-200/70 bg-muted/40 px-2 text-[11px] shadow-none"
                            value={row.perMeterPrice || ""}
                            onChange={(e) =>
                              setCableRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        perMeterPrice: Number(e.target.value) || 0,
                                      }
                                    : r,
                                ),
                              )
                            }
                          />
                        </Field>
                        <Field label="Length (m)">
                          <Input
                            type="number"
                            min={0}
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.meters || ""}
                            onChange={(e) =>
                              setCableRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, meters: Number(e.target.value) || 0 }
                                    : r,
                                ),
                              )
                            }
                          />
                        </Field>
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[11px] font-semibold tabular-nums text-teal-800">
                            {inr(cableAmount(row))}
                          </p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                            onClick={() =>
                              setCableRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
          </div>
                      </div>
                    </div>
                  ))
                )}
                <div className="flex justify-end">
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 border-teal-200/80 bg-teal-50/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-100" onClick={addCableRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Meter */}
          <AccordionItem value="meter">
            <AccordionTrigger className="py-2 text-[13px] font-semibold text-teal-950 hover:no-underline">
              Meter
              <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                · {meterRows.length} row{meterRows.length === 1 ? "" : "s"} ·{" "}
                {inr(sectionTotal("Meter"))}
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-2">
              <div className="space-y-1.5">
                {meterRows.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No rows — Add row.</p>
                ) : (
                  meterRows.map((row) => (
                    <div
                      key={row.id}
                      className="rounded-lg border border-teal-100/80 bg-gradient-to-b from-white to-teal-50/30 p-1.5"
                    >
                      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-5">
                        <Field label="Product">
                          <Input
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.product}
                            onChange={(e) =>
                              setMeterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, product: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder="Product"
                          />
                        </Field>
                        <Field label="Brand">
                          <BrandSelect
                            value={row.brand}
                            options={meterBrands}
                            onChange={(brand) =>
                              setMeterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        brand,
                                        price: fillMeter(brand, r.phases),
                                      }
                                    : r,
                                ),
                              )
                            }
                          />
                        </Field>
                        <Field label="Phase">
                          <Select
                            value={row.phases}
                            onValueChange={(phases) =>
                              setMeterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        phases,
                                        price: fillMeter(r.brand, phases),
                                      }
                                    : r,
                                ),
                              )
                            }
                          >
                            <SelectTrigger className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {INVERTER_PHASE_OPTIONS.map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Price (₹)">
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            className="h-7 border-teal-200/70 bg-muted/40 px-2 text-[11px] shadow-none"
                            value={row.price || ""}
                            onChange={(e) =>
                              setMeterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, price: Number(e.target.value) || 0 }
                                    : r,
                                ),
                              )
                            }
                          />
                        </Field>
                        <Field label="Qty">
                          <Input
                            type="number"
                            min={1}
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.qty || ""}
                            onChange={(e) =>
                              setMeterRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, qty: Number(e.target.value) || 0 }
                                    : r,
                                ),
                              )
                            }
                          />
                        </Field>
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[11px] font-semibold tabular-nums text-teal-800">
                            {inr(meterAmount(row))}
                          </p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                            onClick={() =>
                              setMeterRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
          </div>
                      </div>
                    </div>
                  ))
                )}
                <div className="flex justify-end">
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 border-teal-200/80 bg-teal-50/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-100" onClick={addMeterRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Accessories */}
          <AccordionItem value="accessories">
            <AccordionTrigger className="py-2 text-[13px] font-semibold text-teal-950 hover:no-underline">
              Accessories
              <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                · {accessoryRows.length} row{accessoryRows.length === 1 ? "" : "s"} ·{" "}
                {inr(sectionTotal("Accessories"))}
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-2">
              <div className="space-y-1.5">
                {accessoryRows.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No rows — Add row.</p>
                ) : (
                  accessoryRows.map((row) => {
                    const products = accessoryProductsFor()
                    const productOptions =
                      row.product && !products.includes(row.product)
                        ? [row.product, ...products]
                        : products
                    return (
                      <div
                        key={row.id}
                        className="rounded-lg border border-teal-100/80 bg-gradient-to-b from-white to-teal-50/30 p-1.5"
                      >
                        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                          <Field label="Product">
                            {productOptions.length > 0 ? (
                              <Select
                                value={row.product || undefined}
                                onValueChange={(product) => {
                                  const filled = fillAccessory("", product)
                                  const fromSet = Number(filled.price) || 0
                                  setAccessoryRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id
                                        ? {
                                            ...r,
                                            product,
                                            price: fromSet > 0 ? fromSet : r.price,
                                          }
                                        : r,
                                    ),
                                  )
                                }}
                              >
                                <SelectTrigger className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
                                  <SelectValue placeholder="Product" />
                                </SelectTrigger>
                                <SelectContent>
                                  {productOptions.map((p) => (
                                    <SelectItem key={p} value={p}>
                                      {p}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <Input
                                className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                                value={row.product}
                                onChange={(e) =>
                                  setAccessoryRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id
                                        ? { ...r, product: e.target.value }
                                        : r,
                                    ),
                                  )
                                }
                              />
                            )}
                          </Field>
                          <Field label="Price (₹)">
                            <Input
                              type="number"
                              min={0}
                              step="0.01"
                              className="h-7 border-teal-200/70 bg-muted/40 px-2 text-[11px] shadow-none"
                              value={row.price || ""}
                              onChange={(e) =>
                                setAccessoryRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id
                                      ? { ...r, price: Number(e.target.value) || 0 }
                                      : r,
                                  ),
                                )
                              }
                            />
                          </Field>
                          <Field label="Qty">
                            <Input
                              type="number"
                              min={1}
                              className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                              value={row.qty || ""}
                              onChange={(e) =>
                                setAccessoryRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id
                                      ? { ...r, qty: Number(e.target.value) || 0 }
                                      : r,
                                  ),
                                )
                              }
                            />
                          </Field>
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-[11px] font-semibold tabular-nums text-teal-800">
                              {inr(accessoryAmount(row))}
                            </p>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() =>
                                setAccessoryRows((prev) =>
                                  prev.filter((r) => r.id !== row.id),
                                )
                              }
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
          </div>
                        </div>
                      </div>
                    )
                  })
      )}
                <div className="flex justify-end">
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 border-teal-200/80 bg-teal-50/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-100" onClick={addAccessoryRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
    </div>
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Other */}
          <AccordionItem value="other">
            <AccordionTrigger className="py-2 text-[13px] font-semibold text-teal-950 hover:no-underline">
              Other
              <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                · {otherRows.length} row{otherRows.length === 1 ? "" : "s"} ·{" "}
                {inr(sectionTotal("Other"))}
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-2">
              <div className="space-y-1.5">
                {otherRows.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No rows — Add row.</p>
                ) : (
                  otherRows.map((row) => (
                    <div
                      key={row.id}
                      className="rounded-lg border border-teal-100/80 bg-gradient-to-b from-white to-teal-50/30 p-1.5"
                    >
                      <div className="grid gap-1.5 sm:grid-cols-[1fr_6rem_9rem_auto]">
                        <Field label="Product">
                          <Input
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.product}
                            onChange={(e) =>
                              setOtherRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, product: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder="Product / description"
                          />
                        </Field>
                        <Field label="Qty">
                          <Input
                            type="number"
                            min={1}
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.qty || ""}
                            onChange={(e) =>
                              setOtherRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, qty: Number(e.target.value) || 0 }
                                    : r,
                                ),
                              )
                            }
                          />
                        </Field>
                        <Field label="Price (₹)">
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
                            value={row.price || ""}
                            onChange={(e) =>
                              setOtherRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, price: Number(e.target.value) || 0 }
                                    : r,
                                ),
                              )
                            }
                          />
                        </Field>
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[11px] font-semibold tabular-nums text-teal-800">
                            {inr(otherAmount(row))}
                          </p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                            onClick={() =>
                              setOtherRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
          </div>
                      </div>
                    </div>
                  ))
                )}
                <div className="flex justify-end">
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 border-teal-200/80 bg-teal-50/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-100" onClick={addOtherRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>

      <aside className="overflow-hidden rounded-xl border border-teal-200/80 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-teal-100/80 bg-gradient-to-r from-teal-50/50 via-white to-emerald-50/30 px-2.5 py-1.5">
          <div>
            <p className="text-[12px] font-semibold leading-tight text-teal-950">Summary</p>
            <p className="text-[10px] leading-tight text-muted-foreground">
              Panel / Inverter 5% · rest 18% · Other 0%
            </p>
          </div>
          <div className="rounded-lg bg-teal-50/90 px-2.5 py-1 text-right">
            <p className="text-[9px] font-bold uppercase tracking-wide text-teal-800/70">Final</p>
            <p className="text-sm font-bold tabular-nums text-teal-950">{inr(grandTotal)}</p>
          </div>
        </div>
        <div className="grid gap-1.5 p-2 text-[11px] sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex items-center justify-between gap-2 rounded-md border border-teal-100/70 bg-teal-50/20 px-2 py-1.5">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="font-semibold tabular-nums text-teal-950">{inr(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border border-teal-100/70 bg-teal-50/20 px-2 py-1.5">
            <span className="text-muted-foreground">GST 5%</span>
            <span className="font-semibold tabular-nums text-teal-950">{inr(gst5)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border border-teal-100/70 bg-teal-50/20 px-2 py-1.5">
            <span className="text-muted-foreground">GST 18%</span>
            <span className="font-semibold tabular-nums text-teal-950">{inr(gst18)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border border-teal-100/70 bg-teal-50/20 px-2 py-1.5">
            <span className="text-muted-foreground">Other</span>
            <span className="font-semibold tabular-nums text-teal-950">{inr(otherExempt)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border border-teal-200/80 bg-teal-50/60 px-2 py-1.5 sm:col-span-2 lg:col-span-1">
            <span className="font-semibold text-teal-950">Total GST</span>
            <span className="font-bold tabular-nums text-teal-950">{inr(gstAmount)}</span>
          </div>
        </div>
      </aside>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <Label className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/80">
        {label}
      </Label>
      {children}
    </div>
  )
}

function BrandSelect({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (v: string) => void
  options: string[]
}) {
  const items =
    value && !options.some((name) => name === value) ? [value, ...options] : options
  if (items.length === 0) {
    return (
      <Input
        className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Brand"
      />
    )
  }
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger className="h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none">
        <SelectValue placeholder="Select brand" />
      </SelectTrigger>
      <SelectContent>
        {items.map((name) => (
          <SelectItem key={name} value={name}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
