"use client"

import type React from "react"

import { useState, useEffect, useMemo, useRef } from "react"
import type { ProductSelection } from "@/lib/quotation-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Trash2,
  Sun,
  Zap,
  Cable,
  Gauge,
  Box,
  List,
  Shield,
  type LucideIcon,
} from "lucide-react"
import { DcrConfigDialog } from "@/components/dcr-config-dialog"
import { NonDcrConfigDialog } from "@/components/non-dcr-config-dialog"
import { BothConfigDialog } from "@/components/both-config-dialog"
import { 
  type SystemPricing, 
  type BothSystemPricing,
  getSystemConfigOptionsByType,
  getSystemConfigById,
  configToProductSelection,
  getSystemConfiguration,
  getAvailablePanelSizes,
  getAvailableStructureSizes,
  formatACDBOption,
  formatDCDBOption,
  acdbDcdbLabelsForPhase,
  defaultAcdbDcdbForPhase,
  listAcdbDcdbOptionsForPhase,
  determinePhase,
  resolveQuotationPhase,
  calculateSystemSize,
  dcrPanelSizeForPricingType,
  dcrFormPanelBrandForPricingType,
  dcrPanelPackageForPricingRow,
  DCR_AS_PER_THE_SET,
  panelQuantityForNominalSystemKw,
  bestPanelConfigWithinSystemKw,
  COMMON_PANEL_SIZES_WATTS,
  nonDcrFallbackPanelSizeForBrand,
  PANEL_CAPACITY_DEFAULT_QTY,
  PANEL_CAPACITY_EXTENDED_QTY,
  canUse3480WPanelOption,
  clampPanelQuantityToNominalSystemKw,
  maxAllowedWattsForNominalSystemKw,
  parsePanelSizeWatts,
} from "@/lib/pricing-tables"
import { usePricingTables } from "@/lib/use-pricing-tables"
import { useProductCatalog } from "@/lib/use-product-catalog"
import {
  buildInverterBrandDropdownOptions,
  buildStructureTypeDropdownOptions,
  isUserPinnedStructureType,
  normalizeStructureTypeForPersist,
  QUOTATION_AS_PER_THE_SET_LABEL,
  isAsPerTheSetLabel,
  isPanelRowComplete,
  isInverterInfoComplete,
  buildMeterBrandDropdownOptions,
  getPanelPdfRangeOptionsForBrand,
  defaultPdfPanelRangeKeyForDcrPricingType,
  defaultPdfPanelRangeKeyForPanelBrand,
  defaultPdfPanelRangeKeyForNonDcr80KwPackage,
  cromptonPdfPanelRangeKeyForPanelSize,
  applyDefaultPdfPanelRanges,
  getPanelPdfRangeLabel,
  stripOptionalPdfRangeUnlessChecked,
  TATA_DCR_PANEL_RANGE_KEY,
  type PdfPanelRangeKey,
} from "@/lib/quotation-pdf-display"
import { restoreDcrPackageDisplayForForm, backfillPanelQuantityForPdfRange } from "@/lib/quotation-api-payload"
import { writeLocalQuotationEarthing } from "@/lib/quotation-earthing-local"
import { cn } from "@/lib/utils"

const DEFAULT_QUOTATION_SYSTEM_TYPE = "dcr" as const

/**
 * Earthing selects mirror AC/DC cable sizing: store/display "As per Set" (works with Radix).
 * Custom uses unique sentinels so brand + size never share the same SelectItem value.
 */
const EARTHING_AS_PER_SET_OPTION = "As per Set"
const EARTHING_SIZE_CUSTOM_VALUE = "__earthing_size_custom__"
const EARTHING_BRAND_CUSTOM_VALUE = "__earthing_brand_custom__"

function isTataPanelSelection(p: ProductSelection): boolean {
  return [p.panelBrand, p.dcrPanelBrand, p.nonDcrPanelBrand].some(
    (brand) => String(brand || "").trim().toLowerCase() === "tata",
  )
}
const EARTHING_WIRE_PRESET_SIZES = ["2mm", "4mm", "6mm"] as const
const EARTHING_WIRE_PRESET_BRANDS = ["JMP", "Polycab", "Havells", "KEI", "Finolex"] as const

function compactEarthingLabel(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase()
}

function matchEarthingPreset(value: string, presets: readonly string[]): string | undefined {
  const compact = compactEarthingLabel(value)
  return presets.find((preset) => compactEarthingLabel(preset) === compact)
}

function resolveEarthingSizeSelectValue(size: string | undefined): string {
  const trimmed = String(size || "").trim()
  if (!trimmed || isAsPerTheSetLabel(trimmed)) return EARTHING_AS_PER_SET_OPTION
  return matchEarthingPreset(trimmed, EARTHING_WIRE_PRESET_SIZES) || EARTHING_SIZE_CUSTOM_VALUE
}

function resolveEarthingBrandSelectValue(brand: string | undefined): string {
  const trimmed = String(brand || "").trim()
  if (!trimmed || isAsPerTheSetLabel(trimmed)) return EARTHING_AS_PER_SET_OPTION
  return matchEarthingPreset(trimmed, EARTHING_WIRE_PRESET_BRANDS) || EARTHING_BRAND_CUSTOM_VALUE
}

function earthingSizeFromSelectValue(selectValue: string, previous?: string): string {
  if (selectValue === EARTHING_AS_PER_SET_OPTION || isAsPerTheSetLabel(selectValue)) {
    return EARTHING_AS_PER_SET_OPTION
  }
  if (selectValue === EARTHING_SIZE_CUSTOM_VALUE) {
    const prev = String(previous || "").trim()
    if (
      prev &&
      !isAsPerTheSetLabel(prev) &&
      !(EARTHING_WIRE_PRESET_SIZES as readonly string[]).includes(prev)
    ) {
      return prev
    }
    return ""
  }
  return selectValue
}

function earthingBrandFromSelectValue(selectValue: string, previous?: string): string {
  if (selectValue === EARTHING_AS_PER_SET_OPTION || isAsPerTheSetLabel(selectValue)) {
    return EARTHING_AS_PER_SET_OPTION
  }
  if (selectValue === EARTHING_BRAND_CUSTOM_VALUE) {
    const prev = String(previous || "").trim()
    if (
      prev &&
      !isAsPerTheSetLabel(prev) &&
      !(EARTHING_WIRE_PRESET_BRANDS as readonly string[]).includes(prev)
    ) {
      return prev
    }
    return ""
  }
  return selectValue
}

function PanelCapacity2900Or3480Options({
  visible,
  allow3480W,
  onChange,
}: {
  visible: boolean
  allow3480W: boolean
  onChange: (allow3480W: boolean) => void
}) {
  if (!visible) return null
  return (
    <div className="mt-3 rounded-lg border border-border/70 bg-muted/20 p-3 space-y-2">
      <p className="text-xs text-muted-foreground">
        For 580W on a 3kW package: default is 2,900W (5 panels). Check 3,480W to use 6 panels.
      </p>
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <Checkbox checked={!allow3480W} onCheckedChange={() => onChange(false)} />
        <span>
          <span className="font-medium">2,900W</span>
          <span className="text-muted-foreground"> (5 panels)</span>
        </span>
      </label>
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <Checkbox
          checked={allow3480W}
          onCheckedChange={(value) => onChange(value === true)}
        />
        <span>
          <span className="font-medium">3,480W</span>
          <span className="text-muted-foreground"> (6 panels)</span>
        </span>
      </label>
    </div>
  )
}

type QuotationSystemTypeOption = "dcr" | "non-dcr" | "both"

const SECTION_ICON_TONES = {
  orange: "bg-orange-500/15 text-orange-600 dark:bg-orange-400/15 dark:text-orange-400",
  emerald: "bg-emerald-500/15 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-400",
  sky: "bg-sky-500/15 text-sky-600 dark:bg-sky-400/15 dark:text-sky-400",
  violet: "bg-violet-500/15 text-violet-600 dark:bg-violet-400/15 dark:text-violet-400",
  amber: "bg-amber-500/15 text-amber-600 dark:bg-amber-400/15 dark:text-amber-400",
} as const

function SectionIcon({
  icon: Icon,
  tone = "orange",
  className,
}: {
  icon: LucideIcon
  tone?: keyof typeof SECTION_ICON_TONES
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-lg sm:size-8",
        SECTION_ICON_TONES[tone],
        className,
      )}
    >
      <Icon className="size-3.5" />
    </div>
  )
}

const SYSTEM_TYPE_OPTIONS: Array<{
  value: QuotationSystemTypeOption
  label: string
  description: string
  icon: LucideIcon
  tone: keyof typeof SECTION_ICON_TONES
}> = [
  {
    value: "dcr",
    label: "DCR",
    description: "Subsidy-eligible domestic panels",
    icon: Shield,
    tone: "emerald",
  },
  {
    value: "non-dcr",
    label: "NON DCR",
    description: "Commercial / non-subsidy on-grid",
    icon: Zap,
    tone: "sky",
  },
  {
    value: "both",
    label: "BOTH",
    description: "Split DCR + Non-DCR with subsidy",
    icon: List,
    tone: "violet",
  },
]

function PanelPdfRangeOptions({
  panelBrand,
  selectedKey,
  onChange,
}: {
  panelBrand: string
  selectedKey?: string
  onChange: (key: PdfPanelRangeKey | "") => void
}) {
  const options = getPanelPdfRangeOptionsForBrand(panelBrand)
  if (options.length === 0) return null

  return (
    <div className="mt-3 rounded-lg border border-dashed border-border/80 bg-muted/30 p-3 space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Quotation PDF — panel size range (optional)</p>
      <p className="text-xs text-muted-foreground">
        <strong>Checked</strong> → PDF shows this range (e.g. 500W – 600W).{" "}
        <strong>Unchecked</strong> → PDF shows the exact size you entered (e.g. 620W) × quantity.
      </p>
      {options.map((option) => (
        <label key={option.key} className="flex items-start gap-2 text-sm cursor-pointer">
          <Checkbox
            checked={selectedKey === option.key}
            onCheckedChange={(checked) => onChange(checked === true ? option.key : "")}
            className="mt-0.5"
          />
          <span>
            Show <strong>{option.label}</strong> on PDF
          </span>
        </label>
      ))}
    </div>
  )
}

function CommercialPdfOptions({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="mt-3 rounded-lg border border-dashed border-border/80 bg-muted/30 p-3 space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Quotation PDF — commercial set</p>
      <label className="flex items-start gap-2 text-sm cursor-pointer">
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => onChange(value === true)}
          className="mt-0.5"
        />
        <span>
          <strong>Commercial project</strong> — do not show subsidy on the proposal PDF
        </span>
      </label>
      <p className="text-xs text-muted-foreground">
        Use for commercial installations. Central subsidy and state subsidy fields are hidden, and subsidy terms
        are omitted from page 3 of the PDF.
      </p>
    </div>
  )
}

function LithiumBatteryPdfOptions({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="mt-3 rounded-lg border border-dashed border-border/80 bg-muted/30 p-3 space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Quotation PDF — lithium battery</p>
      <label className="flex items-start gap-2 text-sm cursor-pointer">
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => onChange(value === true)}
          className="mt-0.5"
        />
        <span>
          <strong>Include lithium battery</strong> on the proposal PDF with the capacity entered above
        </span>
      </label>
    </div>
  )
}

interface Props {
  onSubmit: (products: ProductSelection) => void
  onBack: () => void
  initialData?: ProductSelection
  quotationId?: string
  /** Compact chrome when nested in Quotation Details edit dialog. */
  variant?: "page" | "modal"
  submitLabel?: string
  isSaving?: boolean
}

export function ProductSelectionForm({
  onSubmit,
  onBack,
  initialData,
  quotationId,
  variant = "page",
  submitLabel,
  isSaving = false,
}: Props) {
  const isModal = variant === "modal"
  const { catalog } = useProductCatalog()
  const { pricingTables, isLoading: isLoadingPricing, error: pricingError } = usePricingTables()
  const [error, setError] = useState("")
  const [dcrConfigDialogOpen, setDcrConfigDialogOpen] = useState(false)
  const [nonDcrConfigDialogOpen, setNonDcrConfigDialogOpen] = useState(false)
  const [bothConfigDialogOpen, setBothConfigDialogOpen] = useState(false)
  const [hasSelectedDcrConfig, setHasSelectedDcrConfig] = useState(false)
  const [hasSelectedNonDcrConfig, setHasSelectedNonDcrConfig] = useState(false)
  const [hasSelectedBothConfig, setHasSelectedBothConfig] = useState(false)

  // Get panel sizes from pricing tables instead of catalog
  const panelSizesList = getAvailablePanelSizes(pricingTables || undefined)
  const inverterTypesList = catalog?.inverters?.types || []
  const inverterSizesList = catalog?.inverters?.sizes || []
  const inverterBrandsList = buildInverterBrandDropdownOptions(catalog?.inverters?.brands)
  // Get structure sizes from pricing tables instead of catalog
  const structureSizesList = getAvailableStructureSizes(pricingTables || undefined)
  const cableBrandsList = catalog?.cables?.brands || []
  const emptyProductDefaults: ProductSelection = {
      phase: "",
      systemType: DEFAULT_QUOTATION_SYSTEM_TYPE,
      panelBrand: "",
      panelSize: "",
      panelQuantity: 0,
      inverterType: "",
      inverterBrand: "",
      inverterSize: "",
      structureType: "",
      structureSize: "",
      meterBrand: "",
      acCableBrand: "",
      acCableSize: "",
      dcCableBrand: "",
      dcCableSize: "",
      acdb: "",
      dcdb: "",
      earthingWireSize: EARTHING_AS_PER_SET_OPTION,
      earthingWireBrand: "JMP",
      centralSubsidy: 0,
      stateSubsidy: 0,
      hybridInverter: "",
      batteryCapacity: "",
      batteryPrice: 0,
      includeLithiumBattery: false,
      customPanels: [],
      dcrPanelBrand: "",
      dcrPanelSize: "",
      dcrPanelQuantity: 0,
      nonDcrPanelBrand: "",
      nonDcrPanelSize: "",
      nonDcrPanelQuantity: 0,
      pdfPanelRangeKey: "",
      pdfDcrPanelRangeKey: "",
      pdfNonDcrPanelRangeKey: "",
      pdfCommercialSet: false,
      allow3480W: false,
      allowNonDcr3480W: false,
    }

  const [formData, setFormData] = useState<ProductSelection>(() =>
    initialData ? restoreDcrPackageDisplayForForm(initialData) : emptyProductDefaults,
  )

  const structureTypesList = useMemo(
    () => buildStructureTypeDropdownOptions(catalog?.structures?.types, formData.structureType),
    [catalog?.structures?.types, formData.structureType],
  )

  const meterBrandsList = useMemo(
    () => buildMeterBrandDropdownOptions(catalog?.meters?.brands, formData.meterBrand),
    [catalog?.meters?.brands, formData.meterBrand],
  )

  const cableSizesList = useMemo(() => {
    const sizes = [...(catalog?.cables?.sizes || [])]
    for (const size of [formData.acCableSize, formData.dcCableSize]) {
      const trimmed = String(size || "").trim()
      if (!trimmed) continue
      if (!sizes.some((s) => String(s).trim().toLowerCase() === trimmed.toLowerCase())) {
        sizes.push(trimmed)
      }
    }
    return sizes
  }, [catalog?.cables?.sizes, formData.acCableSize, formData.dcCableSize])

  // Use catalog brands + current form brands (Premier Energy for Crompton set)
  const panelBrandsList = useMemo(() => {
    const brands = [...(catalog?.panels?.brands || [])]
    for (const brand of [
      formData.panelBrand,
      formData.dcrPanelBrand,
      formData.nonDcrPanelBrand,
      "Premier Energy",
    ]) {
      const trimmed = String(brand || "").trim()
      if (!trimmed) continue
      if (!brands.some((b) => String(b).trim().toLowerCase() === trimmed.toLowerCase())) {
        brands.push(trimmed)
      }
    }
    return brands
  }, [
    catalog?.panels?.brands,
    formData.panelBrand,
    formData.dcrPanelBrand,
    formData.nonDcrPanelBrand,
  ])

  /** Stable key so parent re-creating `initialData` each render does not wipe in-progress edits. */
  const initialDataSyncKey = useMemo(() => {
    if (!initialData) return ""
    return [
      initialData.systemType,
      initialData.panelBrand,
      initialData.panelSize,
      initialData.panelQuantity,
      initialData.dcrPanelBrand,
      initialData.dcrPanelSize,
      initialData.dcrPanelQuantity,
      initialData.structureType,
      initialData.structureSize,
      initialData.inverterSize,
      initialData.systemPrice,
      initialData.pdfPanelRangeKey,
      initialData.pdfCommercialSet,
      initialData.allow3480W,
      initialData.allowNonDcr3480W,
      initialData.earthingWireBrand,
      initialData.earthingWireSize,
    ].join("|")
  }, [initialData])

  /** Parent earthing fingerprint — only apply server earthing when this changes. */
  const appliedEarthingKeyRef = useRef<string | null>(null)
  /** Once the user picks a brand or size, later package fills must not put JMP / As per Set back. */
  const earthingTouchedRef = useRef(false)

  useEffect(() => {
    if (!initialData) return
    let restored = restoreDcrPackageDisplayForForm(initialData)
    const phase = resolveQuotationPhase(restored)
    if (!restored.acdb?.trim() || !restored.dcdb?.trim()) {
      const defaults = defaultAcdbDcdbForPhase(phase)
      restored = {
        ...restored,
        phase: restored.phase || phase,
        acdb: restored.acdb?.trim() || defaults.acdb,
        dcdb: restored.dcdb?.trim() || defaults.dcdb,
      }
    }
    const incomingEarthingKey = [
      String(restored.earthingWireSize ?? "").trim(),
      String(restored.earthingWireBrand ?? "").trim(),
    ].join("|")
    const [incomingSize, incomingBrand] = incomingEarthingKey.split("|")
    const alreadyTouchedEarthing = earthingTouchedRef.current
    if (
      (incomingBrand && incomingBrand !== "JMP" && !isAsPerTheSetLabel(incomingBrand)) ||
      (incomingSize && !isAsPerTheSetLabel(incomingSize))
    ) {
      earthingTouchedRef.current = true
    }
    setFormData((prev) => {
      // Keep Polycab / 2mm / custom after the user changes them, even if the parent snapshot is still JMP.
      const keepLocalEarthing =
        alreadyTouchedEarthing ||
        (appliedEarthingKeyRef.current != null &&
          appliedEarthingKeyRef.current === incomingEarthingKey)
      // Parent snapshot often still has GI while the dealer already picked HDGI/Mono.
      const keepLocalStructure =
        isUserPinnedStructureType(prev.structureType) &&
        !isUserPinnedStructureType(restored.structureType) &&
        normalizeStructureTypeForPersist(prev.structureType) !==
          normalizeStructureTypeForPersist(restored.structureType)
      const next = {
        ...restored,
        ...(keepLocalEarthing
          ? {
              earthingWireSize: prev.earthingWireSize,
              earthingWireBrand: prev.earthingWireBrand,
            }
          : {}),
        ...(keepLocalStructure ? { structureType: prev.structureType } : {}),
      }
      if (!keepLocalEarthing) {
        appliedEarthingKeyRef.current = incomingEarthingKey
      }
      return next
    })
    if (
      restored.systemType === "dcr" &&
      (restored.panelBrand?.trim() || restored.systemPrice)
    ) {
      setHasSelectedDcrConfig(true)
    }
  }, [initialDataSyncKey])

  // Auto-select default PDF panel range only when brand has a required package range (e.g. Tata).
  // Never re-tick INA / Waaree optional boxes after the dealer left them unchecked.
  useEffect(() => {
    setFormData((prev) => {
      if (prev.pdfUsePanelSizeRange === false && !String(prev.pdfPanelRangeKey || "").trim()) {
        return prev
      }
      const next = applyDefaultPdfPanelRanges(prev)
      if (
        next.pdfPanelRangeKey === prev.pdfPanelRangeKey &&
        next.pdfDcrPanelRangeKey === prev.pdfDcrPanelRangeKey &&
        next.pdfNonDcrPanelRangeKey === prev.pdfNonDcrPanelRangeKey &&
        next.pdfUsePanelSizeRange === prev.pdfUsePanelSizeRange
      ) {
        return prev
      }
      return next
    })
  }, [formData.panelBrand, formData.dcrPanelBrand, formData.nonDcrPanelBrand])

  // Keep panel quantity in sync when PDF range hides the quantity field
  useEffect(() => {
    setFormData((prev) => {
      const next = backfillPanelQuantityForPdfRange(prev)
      if (
        next.panelQuantity === prev.panelQuantity &&
        next.dcrPanelQuantity === prev.dcrPanelQuantity &&
        next.nonDcrPanelQuantity === prev.nonDcrPanelQuantity
      ) {
        return prev
      }
      return next
    })
  }, [
    formData.pdfPanelRangeKey,
    formData.pdfDcrPanelRangeKey,
    formData.pdfNonDcrPanelRangeKey,
    formData.structureSize,
    formData.panelSize,
    formData.dcrPanelSize,
    formData.nonDcrPanelSize,
  ])

  const effectiveSystemType = (formData.systemType || DEFAULT_QUOTATION_SYSTEM_TYPE) as QuotationSystemTypeOption

  const handleSystemTypeChange = (nextType: QuotationSystemTypeOption) => {
    if (nextType === effectiveSystemType) return
    setHasSelectedDcrConfig(false)
    setHasSelectedNonDcrConfig(false)
    setHasSelectedBothConfig(false)
    setError("")
    setFormData((prev) => {
      const commercial = Boolean(prev.pdfCommercialSet)
      return {
        ...emptyProductDefaults,
        systemType: nextType,
        // Commercial DCR/BOTH: subsidy stays 0 (hidden on form + PDF).
        pdfCommercialSet: commercial,
        centralSubsidy: nextType === "non-dcr" || commercial ? 0 : 78000,
        stateSubsidy: 0,
      }
    })
  }

  // Reset browse flags when system type changes (user switched type mid-form)
  useEffect(() => {
    if (!initialData) return
    if (initialData.systemType === formData.systemType) return
    setHasSelectedDcrConfig(false)
    setHasSelectedNonDcrConfig(false)
    setHasSelectedBothConfig(false)
  }, [formData.systemType, initialData?.systemType])

  // When loading initialData (editing), show Meter & Cables / structure even if browse was never clicked.
  useEffect(() => {
    const hasStandardBits = Boolean(
      initialData?.panelBrand ||
        initialData?.panelSize ||
        initialData?.inverterSize ||
        initialData?.meterBrand ||
        initialData?.structureType ||
        initialData?.acCableSize,
    )
    if (initialData?.systemType === "non-dcr" && hasStandardBits) {
      setHasSelectedNonDcrConfig(true)
    }
    if (initialData?.systemType === "dcr" && hasStandardBits) {
      setHasSelectedDcrConfig(true)
    }
    if (
      initialData?.systemType === "both" &&
      (initialData.dcrPanelBrand ||
        initialData.nonDcrPanelBrand ||
        initialData.inverterSize ||
        initialData.meterBrand ||
        initialData.structureType)
    ) {
      setHasSelectedBothConfig(true)
    }
  }, [
    initialData?.systemType,
    initialData?.panelBrand,
    initialData?.panelSize,
    initialData?.inverterSize,
    initialData?.dcrPanelBrand,
    initialData?.nonDcrPanelBrand,
    initialData?.meterBrand,
    initialData?.structureType,
    initialData?.acCableSize,
  ])

  // Determine phase based on system size and inverter size (BOTH: user-selectable, default 3-Phase)
  let systemSizeForPhase = ""
  if (formData.systemType === "both") {
    const dcrKw = formData.dcrPanelSize && formData.dcrPanelQuantity 
      ? (Number.parseFloat(formData.dcrPanelSize.replace("W", "")) * formData.dcrPanelQuantity) / 1000
      : 0
    const nonDcrKw = formData.nonDcrPanelSize && formData.nonDcrPanelQuantity
      ? (Number.parseFloat(formData.nonDcrPanelSize.replace("W", "")) * formData.nonDcrPanelQuantity) / 1000
      : 0
    systemSizeForPhase = `${dcrKw + nonDcrKw}kW`
  } else if (formData.panelSize && formData.panelQuantity) {
    systemSizeForPhase = calculateSystemSize(formData.panelSize, formData.panelQuantity)
  } else if (formData.dcrPanelSize && formData.dcrPanelQuantity) {
    systemSizeForPhase = calculateSystemSize(formData.dcrPanelSize, formData.dcrPanelQuantity)
  }
  
  const currentPhase = formData.phase
    ? (formData.phase as "1-Phase" | "3-Phase")
    : formData.systemType === "both"
    ? ("3-Phase" as "1-Phase" | "3-Phase")
    : formData.inverterSize && systemSizeForPhase
    ? determinePhase(systemSizeForPhase, formData.inverterSize, pricingTables || undefined)
    : formData.inverterSize
    ? (() => {
        const inverterKw = Number.parseFloat(formData.inverterSize.replace("kW", ""))
        if (inverterKw >= 7 || (inverterKw === 5 && !systemSizeForPhase)) {
          return "3-Phase" as "1-Phase" | "3-Phase"
        }
        return "1-Phase" as "1-Phase" | "3-Phase"
      })()
    : "1-Phase" as "1-Phase" | "3-Phase"
  
  const acdbDcdbOptionLists = useMemo(
    () =>
      listAcdbDcdbOptionsForPhase(currentPhase, pricingTables || undefined, {
        acdb: catalog?.acdb?.options,
        dcdb: catalog?.dcdb?.options,
      }),
    [currentPhase, pricingTables, catalog?.acdb?.options, catalog?.dcdb?.options],
  )
  const acdbOptionsList = useMemo(() => {
    const merged = [...new Set([...acdbDcdbOptionLists.acdb, formData.acdb].filter(Boolean))]
    return merged.length > 0 ? merged : [defaultAcdbDcdbForPhase(currentPhase).acdb]
  }, [acdbDcdbOptionLists.acdb, formData.acdb, currentPhase])
  const dcdbOptionsList = useMemo(() => {
    const merged = [...new Set([...acdbDcdbOptionLists.dcdb, formData.dcdb].filter(Boolean))]
    return merged.length > 0 ? merged : [defaultAcdbDcdbForPhase(currentPhase).dcdb]
  }, [acdbDcdbOptionLists.dcdb, formData.dcdb, currentPhase])

  // Ensure non-dcr systems always have 0 subsidies
  useEffect(() => {
    if (formData.systemType === "non-dcr" && (formData.centralSubsidy !== 0 || formData.stateSubsidy !== 0)) {
      setFormData((prev) => ({
        ...prev,
        centralSubsidy: 0,
        stateSubsidy: 0,
      }))
    }
  }, [formData.systemType, formData.centralSubsidy, formData.stateSubsidy])

  // Commercial set (DCR/BOTH): subsidy always 0 — not shown on form or proposal PDF
  useEffect(() => {
    if (!formData.pdfCommercialSet) return
    if (formData.centralSubsidy === 0 && formData.stateSubsidy === 0) return
    setFormData((prev) => ({
      ...prev,
      centralSubsidy: 0,
      stateSubsidy: 0,
    }))
  }, [formData.pdfCommercialSet, formData.centralSubsidy, formData.stateSubsidy])

  const normalizeSizeValue = (value: string) => value.trim().toLowerCase()
  const isValueInList = (value: string, list: string[]) => {
    if (!value || list.length === 0) return true
    const normalized = normalizeSizeValue(value)
    const withUnit = normalized.endsWith("w") ? normalized : `${normalized}w`
    return list.some((item) => {
      const normalizedItem = normalizeSizeValue(item)
      return normalizedItem === normalized || normalizedItem === withUnit
    })
  }
  const toPanelSizeNumber = (value: string): number | null => {
    const cleaned = value.replace(/[^0-9]/g, "")
    const parsed = Number.parseInt(cleaned, 10)
    return Number.isNaN(parsed) ? null : parsed
  }
  const getClosestPanelSizeFromList = (value: string) => {
    if (!value || panelSizesList.length === 0) return value
    if (isValueInList(value, panelSizesList)) {
      const parsed = toPanelSizeNumber(value)
      return parsed ? `${parsed}W` : value
    }
    const target = toPanelSizeNumber(value)
    if (!target) return value
    const numericSizes = panelSizesList
      .map((size) => ({ num: toPanelSizeNumber(size) }))
      .filter((item): item is { num: number } => item.num !== null)
    if (numericSizes.length === 0) return value
    const closest = numericSizes.reduce((best, current) =>
      Math.abs(current.num - target) < Math.abs(best.num - target) ? current : best
    )
    return `${closest.num}W`
  }
  const resolveStructureTypeAfterPackageFill = (
    prevType: string | undefined,
    packageType: string | undefined,
  ): string => {
    if (isUserPinnedStructureType(prevType)) {
      return normalizeStructureTypeForPersist(prevType)
    }
    return normalizeStructureTypeForPersist(packageType) || packageType || prevType || "GI Structure"
  }

  const updateFormData = <K extends keyof ProductSelection>(field: K, value: ProductSelection[K]) => {
    if (field === "earthingWireBrand" || field === "earthingWireSize") {
      earthingTouchedRef.current = true
    }
    setFormData((prev) => {
      const next = {
        ...prev,
        [field]: field === "structureType" ? (normalizeStructureTypeForPersist(String(value || "")) || value) : value,
      }
      if (
        (field === "inverterSize" || field === "structureSize") &&
        String(prev.systemType || "").toLowerCase() === "non-dcr"
      ) {
        const systemSize = String(value || "").trim()
        const phase = next.phase === "1-Phase" || next.phase === "3-Phase" ? next.phase : undefined
        const preset = systemSize
          ? getSystemConfiguration(
              "non-dcr",
              systemSize,
              String(next.panelBrand || ""),
              pricingTables || undefined,
              phase,
            )
          : null
        if (!preset) {
          const fallback = nonDcrFallbackPanelSizeForBrand(String(next.panelBrand || ""))
          if (fallback) {
            next.panelSize = fallback
            const kw = Number.parseFloat(systemSize.replace(/kW/i, ""))
            if (Number.isFinite(kw) && kw > 0) {
              next.panelQuantity = panelQuantityForNominalSystemKw(kw, fallback)
            }
          }
        }
      }
      if (
        quotationId &&
        (field === "earthingWireBrand" || field === "earthingWireSize") &&
        (String(next.earthingWireBrand || "").trim() || String(next.earthingWireSize || "").trim())
      ) {
        writeLocalQuotationEarthing(quotationId, next)
      }
      return next
    })
    setError("")
  }

  const earthingAfterPackageFill = (
    prev: ProductSelection,
    packageSize?: string,
    packageBrand?: string,
  ) => {
    if (earthingTouchedRef.current) {
      return {
        earthingWireSize: prev.earthingWireSize || EARTHING_AS_PER_SET_OPTION,
        earthingWireBrand: prev.earthingWireBrand || "JMP",
      }
    }
    return {
      earthingWireSize: packageSize || prev.earthingWireSize || EARTHING_AS_PER_SET_OPTION,
      earthingWireBrand: packageBrand || prev.earthingWireBrand || "JMP",
    }
  }

  const parseNominalKwFromContext = (products: ProductSelection): number => {
    const structureKw = Number.parseFloat(String(products.structureSize || "").replace(/kW/i, ""))
    const inverterKw = Number.parseFloat(String(products.inverterSize || "").replace(/kW/i, ""))
    const kw = Math.max(
      Number.isFinite(structureKw) && structureKw > 0 ? structureKw : 0,
      Number.isFinite(inverterKw) && inverterKw > 0 ? inverterKw : 0,
    )
    return kw > 0 ? kw : 0
  }

  const panelQtyCapOptions = (
    products: ProductSelection,
    side: "primary" | "dcr" | "nonDcr",
    panelSize?: string | null,
  ) => {
    const size =
      panelSize ||
      (side === "nonDcr"
        ? products.nonDcrPanelSize
        : side === "dcr"
          ? products.dcrPanelSize
          : products.panelSize)
    return {
      allow3480W:
        side === "nonDcr" ? Boolean(products.allowNonDcr3480W) : Boolean(products.allow3480W),
      panelSize: size,
    }
  }

  const maxPanelQtyForSide = (
    products: ProductSelection,
    side: "primary" | "dcr" | "nonDcr",
    panelSize?: string | null,
  ) => {
    const cap = panelQtyCapOptions(products, side, panelSize)
    const size = cap.panelSize
    const nominalKw = parseNominalKwFromContext(products)
    if (nominalKw <= 0 || !size || isAsPerTheSetLabel(String(size))) return 0
    return panelQuantityForNominalSystemKw(nominalKw, size, cap)
  }

  const applyPanelCapacityOption = (
    side: "primary" | "dcr" | "nonDcr",
    allow3480W: boolean,
  ) => {
    setFormData((prev) => {
      const size =
        side === "nonDcr" ? prev.nonDcrPanelSize : side === "dcr" ? prev.dcrPanelSize : prev.panelSize
      const nominalKw = parseNominalKwFromContext(prev)
      const qty = allow3480W ? PANEL_CAPACITY_EXTENDED_QTY : PANEL_CAPACITY_DEFAULT_QTY
      const capped =
        nominalKw > 0 && size
          ? clampPanelQuantityToNominalSystemKw(nominalKw, size, qty, {
              ...panelQtyCapOptions(prev, side, size),
              allow3480W,
            })
          : qty
      if (side === "nonDcr") {
        return { ...prev, allowNonDcr3480W: allow3480W, nonDcrPanelQuantity: capped }
      }
      if (side === "dcr") {
        return { ...prev, allow3480W, dcrPanelQuantity: capped }
      }
      return {
        ...prev,
        allow3480W,
        panelQuantity: capped,
        ...(prev.systemType === "dcr" ? { dcrPanelQuantity: capped } : {}),
      }
    })
    setError("")
  }

  const updatePanelSizeWithAutoQuantity = (
    field: "panelSize" | "dcrPanelSize" | "nonDcrPanelSize",
    rawSize: string,
  ) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: rawSize }
      const nominalKw = parseNominalKwFromContext(next)
      if (nominalKw <= 0) return next

      const parsedPanelW = parsePanelSizeWatts(rawSize)
      if (parsedPanelW <= 0) return next

      const suggestedQty = panelQuantityForNominalSystemKw(nominalKw, rawSize, {
        ...panelQtyCapOptions(next, field === "nonDcrPanelSize" ? "nonDcr" : field === "dcrPanelSize" ? "dcr" : "primary", rawSize),
      })
      if (suggestedQty <= 0) return next

      // Keep dealer-entered quantity when already set; only auto-fill when empty.
      if (field === "panelSize") {
        const keepQty = Number(prev.panelQuantity) > 0 ? Number(prev.panelQuantity) : suggestedQty
        const allow3480W = Boolean(prev.allow3480W) && canUse3480WPanelOption(nominalKw, rawSize)
        const capped =
          nominalKw > 0
            ? clampPanelQuantityToNominalSystemKw(nominalKw, rawSize, keepQty, {
                ...panelQtyCapOptions(next, "primary", rawSize),
                allow3480W,
              })
            : keepQty
        next.panelQuantity = capped
        next.allow3480W = allow3480W
        if (next.systemType === "dcr") next.dcrPanelQuantity = capped
      } else if (field === "dcrPanelSize") {
        const keepQty = Number(prev.dcrPanelQuantity) > 0 ? Number(prev.dcrPanelQuantity) : suggestedQty
        const allow3480W = Boolean(prev.allow3480W) && canUse3480WPanelOption(nominalKw, rawSize)
        next.dcrPanelQuantity =
          nominalKw > 0
            ? clampPanelQuantityToNominalSystemKw(nominalKw, rawSize, keepQty, {
                ...panelQtyCapOptions(next, "dcr", rawSize),
                allow3480W,
              })
            : keepQty
        next.allow3480W = allow3480W
      } else {
        const keepQty =
          Number(prev.nonDcrPanelQuantity) > 0 ? Number(prev.nonDcrPanelQuantity) : suggestedQty
        const allow3480W = Boolean(prev.allowNonDcr3480W) && canUse3480WPanelOption(nominalKw, rawSize)
        next.nonDcrPanelQuantity =
          nominalKw > 0
            ? clampPanelQuantityToNominalSystemKw(nominalKw, rawSize, keepQty, {
                ...panelQtyCapOptions(next, "nonDcr", rawSize),
                allow3480W,
              })
            : keepQty
        next.allowNonDcr3480W = allow3480W
      }
      const isCromptonSet = String(prev.panelType || "").toLowerCase().includes("crompton")
      if (isCromptonSet && (field === "panelSize" || field === "dcrPanelSize")) {
        const range = cromptonPdfPanelRangeKeyForPanelSize(rawSize)
        next.pdfPanelRangeKey = range
        next.pdfUsePanelSizeRange = true
        if (field === "dcrPanelSize") next.pdfDcrPanelRangeKey = range
      }
      return next
    })
    setError("")
  }

  const updatePdfPanelRangeKey = (
    field: "pdfPanelRangeKey" | "pdfDcrPanelRangeKey" | "pdfNonDcrPanelRangeKey",
    key: PdfPanelRangeKey | "",
  ) => {
    setFormData((prev) => {
      const checked = Boolean(key)
      const next = {
        ...prev,
        [field]: key,
        ...(field === "pdfPanelRangeKey"
          ? {
              pdfUsePanelSizeRange: checked,
              pdf_panel_range_key: key || null,
              pdf_use_panel_size_range: checked,
            }
          : {}),
        ...(field === "pdfDcrPanelRangeKey"
          ? { pdf_dcr_panel_range_key: key || null }
          : {}),
        ...(field === "pdfNonDcrPanelRangeKey"
          ? { pdf_non_dcr_panel_range_key: key || null }
          : {}),
      } as ProductSelection
      return next
    })
    setError("")
  }

  const updatePanelBrand = (field: "panelBrand" | "dcrPanelBrand" | "nonDcrPanelBrand", brand: string) => {
    const brandLower = brand.trim().toLowerCase().replace(/\s+/g, " ")
    const isIna = brandLower === "ina"
    const isRenewEnergy = brandLower === "renew energy" || brandLower === "renewenergy"
    const packageMarkers = isIna
      ? {
          panelType: "INA" as const,
          inaDcrPackage: true as const,
          renewEnergyPackage: undefined,
          renew_energy_package: undefined,
        }
      : isRenewEnergy
        ? {
            panelType: "Renew Energy" as const,
            renewEnergyPackage: true as const,
            renew_energy_package: true as const,
            inaDcrPackage: undefined,
          }
        : {
            panelType: undefined,
            inaDcrPackage: undefined,
            renewEnergyPackage: undefined,
            renew_energy_package: undefined,
          }
    setFormData((prev) => {
      const is80KwNonDcr =
        String(prev.systemType || "").toLowerCase() === "non-dcr" &&
        (String(prev.inverterSize || "").trim() === "80kW" ||
          String(prev.structureSize || "").trim() === "80kW" ||
          Number(prev.systemPrice) >= 2500000)
      const defaultRange =
        is80KwNonDcr && field !== "dcrPanelBrand"
          ? (defaultPdfPanelRangeKeyForNonDcr80KwPackage(brand) ?? "")
          : defaultPdfPanelRangeKeyForPanelBrand(brand)
      const systemSizeHint = String(prev.structureSize || prev.inverterSize || "").trim()
      const phaseHint =
        prev.phase === "1-Phase" || prev.phase === "3-Phase" ? prev.phase : undefined
      const applyNonDcrFallback =
        (field === "panelBrand" && String(prev.systemType || "").toLowerCase() === "non-dcr") ||
        field === "nonDcrPanelBrand"
      const hasNonDcrSet =
        applyNonDcrFallback && systemSizeHint
          ? Boolean(
              getSystemConfiguration(
                "non-dcr",
                systemSizeHint,
                brand,
                pricingTables || undefined,
                phaseHint,
              ),
            )
          : true
      const fallbackSize =
        applyNonDcrFallback && !hasNonDcrSet ? nonDcrFallbackPanelSizeForBrand(brand) : ""
      const fallbackKw = fallbackSize ? parseNominalKwFromContext(prev) : 0
      const fallbackQty =
        fallbackSize && fallbackKw > 0 ? panelQuantityForNominalSystemKw(fallbackKw, fallbackSize) : 0
      return {
        ...prev,
        [field]: brand,
        ...packageMarkers,
        ...(field === "panelBrand"
          ? {
              pdfPanelRangeKey: defaultRange,
              pdfUsePanelSizeRange: Boolean(defaultRange),
              ...(fallbackSize ? { panelSize: fallbackSize, ...(fallbackQty > 0 ? { panelQuantity: fallbackQty } : {}) } : {}),
            }
          : {}),
        ...(field === "dcrPanelBrand"
          ? {
              pdfDcrPanelRangeKey: defaultRange,
              panelBrand: brand,
              pdfPanelRangeKey: defaultRange,
              pdfUsePanelSizeRange: Boolean(defaultRange),
            }
          : {}),
        ...(field === "nonDcrPanelBrand"
          ? {
              pdfNonDcrPanelRangeKey: defaultRange,
              ...(fallbackSize
                ? { nonDcrPanelSize: fallbackSize, ...(fallbackQty > 0 ? { nonDcrPanelQuantity: fallbackQty } : {}) }
                : {}),
            }
          : {}),
      }
    })
    setError("")
  }

  const isTataDcrPackage =
    effectiveSystemType === "dcr" && formData.panelBrand?.trim().toLowerCase() === "tata"
  const isTataPanelPackage = isTataPanelSelection(formData)
  const isTataRangeSelected =
    isTataDcrPackage && formData.pdfPanelRangeKey === TATA_DCR_PANEL_RANGE_KEY

  /** DCR package set defines panel/inverter — not entered per SKU (e.g. Tata Jun 2026 sheet). */
  const dcrPackageAsPerSet =
    isTataRangeSelected ||
    (formData.systemType === "dcr" &&
      (isAsPerTheSetLabel(formData.panelSize) ||
        isAsPerTheSetLabel(formData.inverterSize) ||
        isAsPerTheSetLabel(formData.inverterBrand)))
  const hidePanelQtyForSet = dcrPackageAsPerSet
  const tataDcrPanelRangeLabel =
    isTataDcrPackage && formData.pdfPanelRangeKey
      ? getPanelPdfRangeLabel(formData.pdfPanelRangeKey)
      : isTataDcrPackage
        ? getPanelPdfRangeLabel(TATA_DCR_PANEL_RANGE_KEY)
        : null

  // Quick Select dropdown removed - configurations are now selected via Browse dialogs
  // The handlers below (handleDcrConfigSelect, handleNonDcrConfigSelect, handleBothConfigSelect)
  // are used when selecting from the Browse dialogs

  const addCustomPanel = () => {
    setFormData((prev) => ({
      ...prev,
      customPanels: [...(prev.customPanels || []), { brand: "", size: "", quantity: 0, type: "dcr" }],
    }))
  }

  const updateCustomPanel = (index: number, field: string, value: string | number) => {
    setFormData((prev) => ({
      ...prev,
      customPanels: prev.customPanels?.map((panel, i) => (i === index ? { ...panel, [field]: value } : panel)),
    }))
  }

  const removeCustomPanel = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      customPanels: prev.customPanels?.filter((_, i) => i !== index),
    }))
  }

  // Handle BOTH (DCR + NON DCR) configuration selection from Browse dialog
  const handleBothConfigSelect = (config: BothSystemPricing) => {
    // Find matching system configuration preset that includes all component details
    const systemConfig = getSystemConfiguration(
      "both",
      config.systemSize,
      config.panelType,
      pricingTables || undefined,
      config.phase === "1-Phase" || config.phase === "3-Phase" ? config.phase : undefined,
    )
    
    if (systemConfig) {
      // Use the full system configuration preset to fill all fields
      const preFilledData = configToProductSelection(systemConfig)
      
      // For BOTH systems, we need to calculate DCR and NON DCR panel quantities separately
      const dcrKw = Number.parseFloat(config.dcrCapacity.replace("kW", ""))
      const nonDcrKw = Number.parseFloat(config.nonDcrCapacity.replace("kW", ""))
      const dcrW = dcrKw * 1000
      const nonDcrW = nonDcrKw * 1000
      const panelSize = Number.parseFloat(systemConfig.panelSize.replace("W", ""))
      
      const dcrQuantity = panelQuantityForNominalSystemKw(dcrKw, `${panelSize}W`)
      const nonDcrQuantity = panelQuantityForNominalSystemKw(nonDcrKw, `${panelSize}W`)

      const effPhase: "1-Phase" | "3-Phase" =
        config.phase === "1-Phase" || config.phase === "3-Phase"
          ? config.phase
          : systemConfig.phase === "1-Phase" || systemConfig.phase === "3-Phase"
            ? (systemConfig.phase as "1-Phase" | "3-Phase")
            : "3-Phase"
      const phaseDefaults = defaultAcdbDcdbForPhase(effPhase)
      const baseAcdb = systemConfig.acdb || preFilledData.acdb || phaseDefaults.acdb
      const baseDcdb = systemConfig.dcdb || preFilledData.dcdb || phaseDefaults.dcdb
      const acdbForPhase = baseAcdb.replace(/\((1-Phase|3-Phase)\)/, `(${effPhase})`)
      const dcdbForPhase = baseDcdb.replace(/\((1-Phase|3-Phase)\)/, `(${effPhase})`)
      
      setFormData((prev) => {
        const updated = {
          ...prev,
          ...preFilledData,
          structureType: resolveStructureTypeAfterPackageFill(
            prev.structureType,
            preFilledData.structureType,
          ),
          phase: effPhase,
          // Override panel quantities for BOTH system
          dcrPanelBrand: systemConfig.panelBrand,
          dcrPanelSize: getClosestPanelSizeFromList(systemConfig.panelSize),
          dcrPanelQuantity: dcrQuantity,
          nonDcrPanelBrand: systemConfig.panelBrand,
          nonDcrPanelSize: getClosestPanelSizeFromList(systemConfig.panelSize),
          nonDcrPanelQuantity: nonDcrQuantity,
          acdb: acdbForPhase,
          dcdb: dcdbForPhase,
          ...earthingAfterPackageFill(
            prev,
            systemConfig.earthingWireSize || preFilledData.earthingWireSize,
            systemConfig.earthingWireBrand || preFilledData.earthingWireBrand,
          ),
          // BOTH systems require central subsidy (default: 78000) — except commercial (always 0)
          centralSubsidy: prev.pdfCommercialSet
            ? 0
            : (systemConfig.centralSubsidy ?? preFilledData.centralSubsidy ?? (prev.centralSubsidy && prev.centralSubsidy > 0 ? prev.centralSubsidy : 78000)),
          // State subsidy can be set or preserved if it exists
          stateSubsidy: prev.pdfCommercialSet
            ? 0
            : (systemConfig.stateSubsidy ?? preFilledData.stateSubsidy ?? (prev.stateSubsidy || 0)),
          // Store the system price from the selected configuration
          systemPrice: config.price,
        }
        console.log("[ProductSelectionForm] BOTH config selected from dialog - filled all fields:", updated)
        console.log("[ProductSelectionForm] ACDB from config:", systemConfig.acdb, "DCDB from config:", systemConfig.dcdb)
        console.log("[ProductSelectionForm] System price from config:", config.price)
        return updated
      })
      setHasSelectedBothConfig(true)
    } else {
      // Fallback to basic calculation if no preset found
      const dcrKw = Number.parseFloat(config.dcrCapacity.replace("kW", ""))
      const dcrW = dcrKw * 1000
      const nonDcrKw = Number.parseFloat(config.nonDcrCapacity.replace("kW", ""))
      const nonDcrW = nonDcrKw * 1000
      // Include all common panel sizes available in the market
      const dcrBest = bestPanelConfigWithinSystemKw(dcrKw, { panelSizesToTry: COMMON_PANEL_SIZES_WATTS })
      const nonDcrBest = bestPanelConfigWithinSystemKw(nonDcrKw, { panelSizesToTry: COMMON_PANEL_SIZES_WATTS })
      const bestDcrPanelSize = dcrBest.panelSizeW
      const bestDcrQuantity = dcrBest.quantity
      const bestNonDcrPanelSize = nonDcrBest.panelSizeW
      const bestNonDcrQuantity = nonDcrBest.quantity
      
      let panelBrand = "Adani"
      if (config.panelType === "Tata") panelBrand = "Tata"
      else if (config.panelType === "Waaree") panelBrand = "Waaree"
      const fallbackNonDcrSize = nonDcrFallbackPanelSizeForBrand(panelBrand)
      const nonDcrFromFallback = fallbackNonDcrSize
        ? bestPanelConfigWithinSystemKw(nonDcrKw, { preferredPanelSize: fallbackNonDcrSize })
        : nonDcrBest
      const nonDcrPanelSize = fallbackNonDcrSize || `${nonDcrFromFallback.panelSizeW}W`
      const nonDcrPanelQuantity = fallbackNonDcrSize ? nonDcrFromFallback.quantity : bestNonDcrQuantity
      
      const bothPhase: "1-Phase" | "3-Phase" =
        config.phase === "1-Phase" || config.phase === "3-Phase" ? config.phase : "3-Phase"
      const { acdb: defaultAcdb, dcdb: defaultDcdb } = defaultAcdbDcdbForPhase(bothPhase)
      
      setFormData((prev) => ({
        ...prev,
        phase: bothPhase,
        dcrPanelBrand: panelBrand,
        dcrPanelSize: `${bestDcrPanelSize}W`,
        dcrPanelQuantity: bestDcrQuantity,
        nonDcrPanelBrand: panelBrand,
        nonDcrPanelSize,
        nonDcrPanelQuantity,
        inverterType: "String Inverter",
        inverterBrand: "Polycab",
        inverterSize: config.inverterSize,
        acdb: panelBrand === "Tata" ? DCR_AS_PER_THE_SET : defaultAcdb,
        dcdb: panelBrand === "Tata" ? DCR_AS_PER_THE_SET : defaultDcdb,
        ...earthingAfterPackageFill(prev),
        // DCR systems require central subsidy (mandatory: 78000) — except commercial (always 0)
        centralSubsidy: prev.pdfCommercialSet
          ? 0
          : (prev.centralSubsidy && prev.centralSubsidy > 0 ? prev.centralSubsidy : 78000),
        stateSubsidy: prev.pdfCommercialSet ? 0 : (prev.stateSubsidy || 0),
      }))
      setHasSelectedBothConfig(true)
    }
  }

  // Handle NON DCR configuration selection from Browse dialog
  const handleNonDcrConfigSelect = (config: SystemPricing) => {
    // Find matching system configuration preset that includes all component details
    const systemConfig = getSystemConfiguration(
      "non-dcr",
      config.systemSize,
      config.panelType,
      pricingTables || undefined,
      config.phase === "1-Phase" || config.phase === "3-Phase" ? config.phase : undefined,
    )
    
    if (systemConfig) {
      // Use the full system configuration preset to fill all fields
      const preFilledData = configToProductSelection(systemConfig)
      const panelSizeToSet = getClosestPanelSizeFromList(systemConfig.panelSize || preFilledData.panelSize || "")
      const effPhase: "1-Phase" | "3-Phase" =
        config.phase === "1-Phase" || config.phase === "3-Phase"
          ? config.phase
          : systemConfig.phase === "1-Phase" || systemConfig.phase === "3-Phase"
            ? systemConfig.phase
            : "1-Phase"
      const { acdb: acdbForPhase, dcdb: dcdbForPhase } = acdbDcdbLabelsForPhase(
        effPhase,
        systemConfig.acdb || preFilledData.acdb,
        systemConfig.dcdb || preFilledData.dcdb,
      )
      const packagePanelBrand = systemConfig.panelBrand || config.panelType || ""
      const packageBrandLower = packagePanelBrand.trim().toLowerCase().replace(/\s+/g, " ")
      const isRenewEnergyPackage =
        packageBrandLower === "renew energy" || packageBrandLower === "renewenergy"
      const pdfRangeKey =
        config.systemSize === "80kW"
          ? (defaultPdfPanelRangeKeyForNonDcr80KwPackage(packagePanelBrand) ?? "")
          : ""

      setFormData((prev) => {
        const updated = {
          ...prev,
          ...preFilledData,
          structureType: resolveStructureTypeAfterPackageFill(
            prev.structureType,
            preFilledData.structureType,
          ),
          phase: effPhase,
          panelSize: panelSizeToSet,
          acdb: acdbForPhase,
          dcdb: dcdbForPhase,
          ...earthingAfterPackageFill(
            prev,
            systemConfig.earthingWireSize || preFilledData.earthingWireSize,
            systemConfig.earthingWireBrand || preFilledData.earthingWireBrand,
          ),
          // NON-DCR systems should always have 0 subsidies
          centralSubsidy: 0,
          stateSubsidy: 0,
          // Store the system price from the selected configuration
          systemPrice: config.price,
          pdfPanelRangeKey: pdfRangeKey,
          pdfUsePanelSizeRange: Boolean(pdfRangeKey),
          // Clear sticky Renew Energy markers when switching to Adani / Waaree / etc.
          panelType: isRenewEnergyPackage ? "Renew Energy" : undefined,
          renewEnergyPackage: isRenewEnergyPackage ? true : undefined,
          renew_energy_package: isRenewEnergyPackage ? true : undefined,
        }
        console.log("[ProductSelectionForm] NON DCR config selected from dialog - filled all fields:", updated)
        console.log("[ProductSelectionForm] ACDB from config:", systemConfig.acdb, "DCDB from config:", systemConfig.dcdb)
        console.log("[ProductSelectionForm] System price from config:", config.price)
        return updated
      })
      setHasSelectedNonDcrConfig(true)
    } else {
      // Fallback to basic calculation if no preset found
      const systemKw = Number.parseFloat(config.systemSize.replace("kW", ""))
      const panelBrand =
        config.panelType === "Tata"
          ? "Tata"
          : config.panelType === "Waaree"
            ? "Waaree"
            : config.panelType === "Renew Energy" ||
                String(config.panelType).trim().toLowerCase().replace(/\s+/g, " ") === "renew energy"
              ? "Renew Energy"
              : "Adani"
      const isRenewEnergyPackage = panelBrand === "Renew Energy"
      const preferredSize = nonDcrFallbackPanelSizeForBrand(panelBrand)
      const nonDcrBest = preferredSize
        ? bestPanelConfigWithinSystemKw(systemKw, { preferredPanelSize: preferredSize })
        : bestPanelConfigWithinSystemKw(systemKw, {
            panelSizesToTry: COMMON_PANEL_SIZES_WATTS,
          })

      const systemSizeForPhase = `${systemKw}kW`
      const fallbackPhase = determinePhase(systemSizeForPhase, config.inverterSize, pricingTables || undefined)
      const { acdb: defaultAcdb, dcdb: defaultDcdb } = defaultAcdbDcdbForPhase(fallbackPhase)
      const pdfRangeKey =
        config.systemSize === "80kW"
          ? (defaultPdfPanelRangeKeyForNonDcr80KwPackage(panelBrand) ?? "")
          : ""
      
      setFormData((prev) => ({
        ...prev,
        phase: fallbackPhase,
        panelBrand,
        panelSize: preferredSize || (nonDcrBest.panelSizeW > 0 ? `${nonDcrBest.panelSizeW}W` : ""),
        panelQuantity: nonDcrBest.quantity,
        inverterType: "String Inverter",
        inverterBrand: "Polycab",
        inverterSize: config.inverterSize,
        acdb: panelBrand.trim().toLowerCase() === "tata" ? DCR_AS_PER_THE_SET : defaultAcdb,
        dcdb: panelBrand.trim().toLowerCase() === "tata" ? DCR_AS_PER_THE_SET : defaultDcdb,
        ...earthingAfterPackageFill(prev),
        // NON-DCR systems should always have 0 subsidies
        centralSubsidy: 0,
        stateSubsidy: 0,
        pdfPanelRangeKey: pdfRangeKey,
        pdfUsePanelSizeRange: Boolean(pdfRangeKey),
        systemPrice: config.price,
        panelType: isRenewEnergyPackage ? "Renew Energy" : undefined,
        renewEnergyPackage: isRenewEnergyPackage ? true : undefined,
        renew_energy_package: isRenewEnergyPackage ? true : undefined,
      }))
      setHasSelectedNonDcrConfig(true)
    }
  }

  // Handle DCR configuration selection from Browse dialog
  const handleDcrConfigSelect = (config: SystemPricing) => {
    // Validate config price before proceeding
    if (!config.price || config.price <= 0) {
      console.error("[ProductSelectionForm] Invalid config price:", config.price)
      setError(`Invalid configuration price: ${config.price}. Please select a valid configuration.`)
      return
    }

    // Find matching system configuration preset that includes all component details
    const packagePhase =
      config.phase === "1-Phase" || config.phase === "3-Phase" ? config.phase : undefined

    const panelPackage = dcrPanelPackageForPricingRow(config)
    const { pricingPanelType, panelBrand: selectedPanelBrand, panelSize: panelSizeToSet, panelQuantity: panelQuantityToSet } =
      panelPackage
    const isTataPackage = pricingPanelType === "Tata"
    const isInaPackage = pricingPanelType === "INA"
    const isCromptonSet =
      pricingPanelType === "Crompton set" ||
      pricingPanelType.toLowerCase().includes("crompton")
    const inaMarkers = isInaPackage ? { panelType: "INA" as const, inaDcrPackage: true as const } : {}
    const cromptonMarkers = isCromptonSet ? { panelType: "Crompton set" as const } : {}

    const systemConfig = getSystemConfiguration(
      "dcr",
      config.systemSize,
      config.panelType,
      pricingTables || undefined,
      packagePhase,
    )

    if (systemConfig) {
      // Use the full system configuration preset to fill all fields
      const preFilledData = configToProductSelection(systemConfig)
      const inverterBrandToSet = isTataPackage
        ? DCR_AS_PER_THE_SET
        : isCromptonSet
          ? "Crompton"
          : systemConfig.inverterBrand || preFilledData.inverterBrand || "Vsole/Xwatt"
      const inverterSizeToSet = isTataPackage
        ? DCR_AS_PER_THE_SET
        : isCromptonSet
          ? (config.inverterSize || systemConfig.inverterSize || config.systemSize || "3kW")
          : config.inverterSize || systemConfig.inverterSize || preFilledData.inverterSize || ""

      const effPhase: "1-Phase" | "3-Phase" =
        packagePhase ||
        (systemConfig.phase === "1-Phase" || systemConfig.phase === "3-Phase"
          ? systemConfig.phase
          : "1-Phase")
      const { acdb: acdbForPhase, dcdb: dcdbForPhase } = acdbDcdbLabelsForPhase(
        effPhase,
        systemConfig.acdb || preFilledData.acdb || (isCromptonSet ? "Crompton (1-Phase)" : undefined),
        systemConfig.dcdb || preFilledData.dcdb || (isCromptonSet ? "Crompton (1-Phase)" : undefined),
        isCromptonSet ? "Crompton" : undefined,
      )
      const pdfRangeKey = isTataPackage
        ? TATA_DCR_PANEL_RANGE_KEY
        : isCromptonSet
          ? cromptonPdfPanelRangeKeyForPanelSize(panelSizeToSet)
          : (defaultPdfPanelRangeKeyForDcrPricingType(pricingPanelType) ??
            defaultPdfPanelRangeKeyForPanelBrand(selectedPanelBrand) ??
            "")

      setFormData((prev) => {
        const updated = {
          ...prev,
          ...preFilledData,
          structureType: resolveStructureTypeAfterPackageFill(
            prev.structureType,
            preFilledData.structureType,
          ),
          ...inaMarkers,
          ...cromptonMarkers,
          phase: effPhase,
          inverterBrand: inverterBrandToSet,
          inverterSize: inverterSizeToSet,
          // Keep DCR-specific fields in sync with selected configuration brand/size
          dcrPanelBrand: selectedPanelBrand,
          dcrPanelSize: panelSizeToSet,
          dcrPanelQuantity: panelQuantityToSet,
          // Preserve legacy panel fields for downstream calculations that still reference them
          panelBrand: selectedPanelBrand,
          panelSize: panelSizeToSet,
          panelQuantity: panelQuantityToSet,
          acdb: acdbForPhase,
          dcdb: dcdbForPhase,
          ...earthingAfterPackageFill(
            prev,
            systemConfig.earthingWireSize || preFilledData.earthingWireSize,
            systemConfig.earthingWireBrand || preFilledData.earthingWireBrand,
          ),
          // Set subsidies from config (DCR default 78000) — commercial set always 0
          centralSubsidy: prev.pdfCommercialSet
            ? 0
            : (systemConfig.centralSubsidy ?? preFilledData.centralSubsidy ?? (systemConfig.systemType === "dcr" ? 78000 : (prev.centralSubsidy || 0))),
          stateSubsidy: prev.pdfCommercialSet
            ? 0
            : (systemConfig.stateSubsidy ?? preFilledData.stateSubsidy ?? (prev.stateSubsidy || 0)),
          // Store the system price from the selected configuration - CRITICAL: must be > 0
          systemPrice: config.price,
          pdfPanelRangeKey: pdfRangeKey,
          pdfUsePanelSizeRange: Boolean(pdfRangeKey),
        } satisfies ProductSelection
        console.log("[ProductSelectionForm] DCR config selected from dialog - filled all fields:", updated)
        console.log("[ProductSelectionForm] ACDB from config:", systemConfig.acdb, "DCDB from config:", systemConfig.dcdb)
        console.log("[ProductSelectionForm] System price from config:", config.price)
        
        // Validate systemPrice was set correctly
        if (!updated.systemPrice || updated.systemPrice <= 0) {
          console.error("[ProductSelectionForm] ERROR: systemPrice is invalid after setting:", updated.systemPrice)
          setError(`Failed to set system price. Please try selecting the configuration again.`)
        }
        return updated
      })
      setHasSelectedDcrConfig(true)
    } else {
      const fallbackPhase: "1-Phase" | "3-Phase" =
        config.phase === "1-Phase" || config.phase === "3-Phase"
          ? config.phase
          : determinePhase(config.systemSize, config.inverterSize, pricingTables || undefined)
      const { acdb: defaultAcdb, dcdb: defaultDcdb } = acdbDcdbLabelsForPhase(fallbackPhase)
      const pdfRangeKey = isTataPackage
        ? TATA_DCR_PANEL_RANGE_KEY
        : isCromptonSet
          ? cromptonPdfPanelRangeKeyForPanelSize(panelSizeToSet)
          : (defaultPdfPanelRangeKeyForDcrPricingType(pricingPanelType) ??
            defaultPdfPanelRangeKeyForPanelBrand(selectedPanelBrand) ??
            "")
      const { acdb: cromptonAcdb, dcdb: cromptonDcdb } = isCromptonSet
        ? acdbDcdbLabelsForPhase(fallbackPhase, undefined, undefined, "Crompton")
        : { acdb: defaultAcdb, dcdb: defaultDcdb }

      setFormData((prev) => ({
        ...prev,
        ...inaMarkers,
        ...cromptonMarkers,
        phase: fallbackPhase,
        dcrPanelBrand: selectedPanelBrand,
        dcrPanelSize: panelSizeToSet,
        dcrPanelQuantity: panelQuantityToSet,
        panelBrand: selectedPanelBrand,
        panelSize: panelSizeToSet,
        panelQuantity: panelQuantityToSet,
        inverterType: "String Inverter",
        inverterBrand: isTataPackage
          ? DCR_AS_PER_THE_SET
          : isCromptonSet
            ? "Crompton"
            : "Vsole/Xwatt",
        inverterSize: isTataPackage
          ? DCR_AS_PER_THE_SET
          : isCromptonSet
            ? (config.inverterSize || config.systemSize || "3kW")
            : config.inverterSize,
        structureType: resolveStructureTypeAfterPackageFill(prev.structureType, "GI Structure"),
        structureSize: config.systemSize,
        acdb: isTataPackage ? DCR_AS_PER_THE_SET : cromptonAcdb,
        dcdb: isTataPackage ? DCR_AS_PER_THE_SET : cromptonDcdb,
        ...earthingAfterPackageFill(prev),
        systemPrice: config.price,
        centralSubsidy: prev.pdfCommercialSet
          ? 0
          : (prev.centralSubsidy && prev.centralSubsidy > 0 ? prev.centralSubsidy : 78000),
        stateSubsidy: prev.pdfCommercialSet ? 0 : (prev.stateSubsidy || 0),
        pdfPanelRangeKey: pdfRangeKey,
        pdfUsePanelSizeRange: Boolean(pdfRangeKey),
      }))
      setHasSelectedDcrConfig(true)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!effectiveSystemType) {
      setError("Please select a system type")
      window.scrollTo({ top: 0, behavior: "smooth" })
      return
    }

    if (effectiveSystemType === "both") {
      if (
        !isPanelRowComplete(
          formData.dcrPanelBrand || "",
          formData.dcrPanelSize || "",
          formData.dcrPanelQuantity || 0,
          formData.pdfDcrPanelRangeKey,
        )
      ) {
        setError("Please complete DCR panel selection")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      if (
        !isPanelRowComplete(
          formData.nonDcrPanelBrand || "",
          formData.nonDcrPanelSize || "",
          formData.nonDcrPanelQuantity || 0,
          formData.pdfNonDcrPanelRangeKey,
        )
      ) {
        setError("Please complete Non-DCR panel selection")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      if (!formData.inverterType || !isInverterInfoComplete(formData.inverterBrand, formData.inverterSize)) {
        setError("Please complete inverter selection")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      // Validate other required fields for BOTH system
      if (!formData.structureType || !formData.structureSize) {
        setError("Please complete structure selection")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      if (!formData.meterBrand) {
        setError("Please select a meter brand")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      if (!formData.acCableBrand || !formData.acCableSize || !formData.dcCableBrand || !formData.dcCableSize) {
        setError("Please complete cable selection")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      if (!formData.acdb || !formData.dcdb) {
        setError("Please select ACDB and DCDB")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
    } else {
      if (
        !isPanelRowComplete(
          formData.panelBrand || "",
          formData.panelSize || "",
          formData.panelQuantity || 0,
          formData.pdfPanelRangeKey,
        )
      ) {
        setError("Please complete panel selection")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      if (!formData.inverterType || !isInverterInfoComplete(formData.inverterBrand, formData.inverterSize)) {
        setError("Please complete inverter selection")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      // Validate other required fields for DCR/NON DCR systems
      if (!formData.structureType || !formData.structureSize) {
        setError("Please complete structure selection")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      if (!formData.meterBrand) {
        setError("Please select a meter brand")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      if (!formData.acCableBrand || !formData.acCableSize || !formData.dcCableBrand || !formData.dcCableSize) {
        setError("Please complete cable selection")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      if (!formData.acdb || !formData.dcdb) {
        setError("Please select ACDB and DCDB")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
    }

    // CUSTOMIZE option commented out - validation removed
    // if (formData.systemType === "customize" && (!formData.customPanels || formData.customPanels.length === 0)) {
    //   setError("Please add at least one panel configuration for custom setup")
    //   return
    // }

    if (
      (!Number.isFinite(Number(formData.systemPrice)) || Number(formData.systemPrice) <= 0)
    ) {
      setError("Please select a pricing table configuration so system price is set correctly.")
      window.scrollTo({ top: 0, behavior: "smooth" })
      return
    }

    // Validate subsidies: DCR and BOTH require central subsidy (not for commercial PDF set)
    if (
      !formData.pdfCommercialSet &&
      (effectiveSystemType === "dcr" || effectiveSystemType === "both")
    ) {
      if (!formData.centralSubsidy || formData.centralSubsidy <= 0) {
        setError("Central subsidy is mandatory for DCR and BOTH systems. Please set a valid central subsidy amount.")
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
    }

    const normalizedProducts = stripOptionalPdfRangeUnlessChecked(
      backfillPanelQuantityForPdfRange(
        restoreDcrPackageDisplayForForm({
          ...formData,
          systemType: effectiveSystemType,
          phase: formData.phase || currentPhase,
          structureType:
            normalizeStructureTypeForPersist(formData.structureType) || formData.structureType,
          stateSubsidy: formData.pdfCommercialSet ? 0 : Number(formData.stateSubsidy) || 0,
          centralSubsidy: formData.pdfCommercialSet ? 0 : Number(formData.centralSubsidy) || 0,
          // Persist unchecked explicitly so reopen / PDF never revive INA 500–600W.
          pdfPanelRangeKey: formData.pdfPanelRangeKey || "",
          pdfUsePanelSizeRange: Boolean(formData.pdfPanelRangeKey),
        }),
      ),
    )

    setFormData(normalizedProducts)
    setError("")
    onSubmit(normalizedProducts)
  }

  const showDcrFields = effectiveSystemType === "dcr"
  const showBothFields = effectiveSystemType === "both"
  const showCustomizeFields = formData.systemType === "customize"
  const showStandardFields =
    effectiveSystemType && !showCustomizeFields && !showBothFields
  const hasPackageOrSavedProducts = Boolean(
    formData.meterBrand ||
      formData.structureType ||
      formData.inverterBrand ||
      formData.panelBrand ||
      formData.dcrPanelBrand ||
      formData.nonDcrPanelBrand ||
      formData.acCableSize,
  )
  const hasSelectedStandardConfig =
    (effectiveSystemType === "non-dcr" && (hasSelectedNonDcrConfig || hasPackageOrSavedProducts)) ||
    (effectiveSystemType === "dcr" && (hasSelectedDcrConfig || hasPackageOrSavedProducts))
  const showBothMeterCables = hasSelectedBothConfig || (showBothFields && hasPackageOrSavedProducts)
  /** Commercial PDF set: hide subsidy inputs (also omit from proposal PDF). */
  const showSubsidyFields = !Boolean(formData.pdfCommercialSet)

  // Auto-select catalog-safe ACDB/DCDB (Havells+Elmex / Elmex) when package phase is known.
  // Tata packages include ACDB/DCDB in the set — keep As per the set.
  // Remap plain "Havells (...)" which is not on the live catalog allowlist.
  useEffect(() => {
    if (!hasSelectedStandardConfig && !showBothFields) return

    const phase: "1-Phase" | "3-Phase" =
      formData.phase === "1-Phase" || formData.phase === "3-Phase" ? formData.phase : currentPhase
    const defaults = defaultAcdbDcdbForPhase(phase)
    const tataPackage = isTataPanelSelection(formData)

    setFormData((prev) => {
      const updates: Partial<ProductSelection> = {}
      if (prev.phase !== phase) updates.phase = phase
      if (tataPackage) {
        if (prev.acdb !== DCR_AS_PER_THE_SET) updates.acdb = DCR_AS_PER_THE_SET
        if (prev.dcdb !== DCR_AS_PER_THE_SET) updates.dcdb = DCR_AS_PER_THE_SET
      } else {
        if (!prev.acdb?.trim()) updates.acdb = defaults.acdb
        else {
          const safeAcdb = acdbDcdbLabelsForPhase(phase, prev.acdb, prev.dcdb).acdb
          if (safeAcdb !== prev.acdb) updates.acdb = safeAcdb
        }
        if (!prev.dcdb?.trim()) updates.dcdb = defaults.dcdb
        else {
          const safeDcdb = acdbDcdbLabelsForPhase(phase, prev.acdb, prev.dcdb).dcdb
          if (safeDcdb !== prev.dcdb) updates.dcdb = safeDcdb
        }
      }
      if (Object.keys(updates).length === 0) return prev
      return { ...prev, ...updates }
    })
  }, [
    hasSelectedStandardConfig,
    showBothFields,
    currentPhase,
    formData.phase,
    formData.acdb,
    formData.dcdb,
    formData.panelBrand,
    formData.dcrPanelBrand,
    formData.nonDcrPanelBrand,
  ])

  const showBatteryFields = formData.inverterType === "Hybrid Inverter"

  const resolvedSubmitLabel =
    submitLabel || (isModal ? "Save Configuration" : "Continue to Confirmation")

  return (
    <div>
    <Card
      className={cn(
        "gap-0 overflow-hidden border-border/80 py-0 shadow-none dark:border-white/[0.08]",
        !isModal && "dark:bg-[#141414]",
      )}
    >
      {!isModal ? (
      <CardHeader className="flex flex-row items-center gap-2 space-y-0 border-b border-border/60 bg-gradient-to-r from-orange-500/10 to-transparent px-3 py-2.5 dark:border-white/[0.06] sm:px-3.5">
        <SectionIcon icon={Sun} />
        <div className="min-w-0">
          <CardTitle className="text-sm font-semibold dark:text-zinc-50 sm:text-base">
            Product Selection
          </CardTitle>
          <CardDescription className="text-[11px]">
            Configure system type, then browse a package
          </CardDescription>
        </div>
      </CardHeader>
      ) : null}
      <CardContent className={cn(isModal ? "p-0 pt-0" : "p-3 sm:p-3.5")}>
        <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-3.5">
          {error && (
            <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-2.5 text-sm text-destructive">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground dark:text-zinc-400">
              System type *
            </Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {SYSTEM_TYPE_OPTIONS.map((option) => {
                const selected = effectiveSystemType === option.value
                return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleSystemTypeChange(option.value)}
                  className={cn(
                    "rounded-xl border p-2.5 text-left transition-colors sm:p-3",
                    selected
                      ? "border-orange-500/50 bg-orange-500/10 ring-2 ring-orange-500/25 dark:border-orange-400/40 dark:bg-orange-400/10"
                      : "border-border hover:border-orange-400/40 dark:border-white/10 dark:hover:border-white/20 dark:hover:bg-white/[0.03]",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <SectionIcon icon={option.icon} tone={option.tone} className="size-7" />
                    <p className="text-sm font-semibold text-foreground dark:text-zinc-50">{option.label}</p>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{option.description}</p>
                </button>
                )
              })}
            </div>
          </div>

          {showBothFields && (
            <>
              {/* BOTH Configuration Selector */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="mb-2.5 flex flex-col gap-2 sm:mb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <SectionIcon icon={List} tone="violet" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-medium break-words">BOTH (DCR + NON DCR) Configuration</h3>
                      <p className="text-xs text-muted-foreground">Select a pre-configured BOTH system</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setBothConfigDialogOpen(true)}
                    className="flex w-full items-center justify-center gap-2 dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950 sm:w-auto"
                  >
                    <List className="size-3.5" />
                    <span className="hidden sm:inline">Browse BOTH Configurations</span>
                    <span className="sm:hidden">Browse Configurations</span>
                  </Button>
                </div>
                {/* Quick Select dropdown removed - use Browse button to select configuration */}
              </div>

              {/* DCR Panel, Non-DCR Panel, Inverter - visible only after Browse BOTH selection */}
              {hasSelectedBothConfig && (
              <>
              {/* DCR Panel Selection */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="mb-2.5 flex flex-wrap items-center gap-2">
                  <SectionIcon icon={Sun} tone="emerald" />
                  <h3 className="text-sm font-medium">DCR Panel Configuration</h3>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">With Subsidy</span>
                  {(() => {
                    const panelW = formData.dcrPanelSize ? Number.parseFloat(formData.dcrPanelSize.replace("W", "")) : 0
                    const quantity = formData.dcrPanelQuantity || 0
                    const totalW = panelW * quantity
                    return totalW > 0 ? (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                        Total: {totalW.toLocaleString()}W
                      </span>
                    ) : null
                  })()}
                </div>
                <div
                  className="grid grid-cols-1 gap-3 sm:gap-4 p-3 sm:p-4 bg-green-50/50 rounded-lg border border-green-100 sm:grid-cols-3"
                >
                  <div>
                    <Label>DCR Panel Brand *</Label>
                    <Select value={formData.dcrPanelBrand} onValueChange={(v) => updatePanelBrand("dcrPanelBrand", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {panelBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>DCR Panel Size *</Label>
                    <Input
                      value={formData.dcrPanelSize || ""}
                      onChange={(e) => updatePanelSizeWithAutoQuantity("dcrPanelSize", e.target.value)}
                      placeholder={`e.g., ${panelSizesList.join(", ")}`}
                    />
                  </div>
                  <div>
                    <Label>DCR Panel Quantity *</Label>
                      <Input
                        type="number"
                        min="1"
                        max={maxPanelQtyForSide(formData, "dcr") || undefined}
                        value={formData.dcrPanelQuantity || ""}
                        onChange={(e) => {
                          const raw = Number.parseInt(e.target.value, 10)
                          if (Number.isNaN(raw) || raw < 0) {
                            updateFormData("dcrPanelQuantity", 0)
                            return
                          }
                          setFormData((prev) => {
                            const nominalKw = parseNominalKwFromContext(prev)
                            const qty =
                              nominalKw > 0 && prev.dcrPanelSize
                                ? clampPanelQuantityToNominalSystemKw(nominalKw, prev.dcrPanelSize, raw, {
                                    ...panelQtyCapOptions(prev, "dcr"),
                                  })
                                : raw
                            return { ...prev, dcrPanelQuantity: qty }
                          })
                        }}
                        placeholder="Enter quantity"
                      />
                      {(() => {
                        const panelW = formData.dcrPanelSize
                          ? Number.parseFloat(formData.dcrPanelSize.replace("W", ""))
                          : 0
                        const quantity = formData.dcrPanelQuantity || 0
                        const totalW = panelW * quantity
                        return totalW > 0 ? (
                          <p className="text-xs text-muted-foreground mt-1 font-medium">
                            Total: {totalW.toLocaleString()}W
                          </p>
                        ) : null
                      })()}
                    </div>
                </div>
                <PanelCapacity2900Or3480Options
                  visible={canUse3480WPanelOption(
                    parseNominalKwFromContext(formData),
                    formData.dcrPanelSize,
                  )}
                  allow3480W={Boolean(formData.allow3480W)}
                  onChange={(allow) => applyPanelCapacityOption("dcr", allow)}
                />
                <PanelPdfRangeOptions
                  panelBrand={formData.dcrPanelBrand || ""}
                  selectedKey={formData.pdfDcrPanelRangeKey}
                  onChange={(key) => updatePdfPanelRangeKey("pdfDcrPanelRangeKey", key)}
                />
                <CommercialPdfOptions
                  checked={Boolean(formData.pdfCommercialSet)}
                  onChange={(checked) => {
                    setFormData((prev) => ({
                      ...prev,
                      pdfCommercialSet: checked,
                      ...(checked ? { centralSubsidy: 0, stateSubsidy: 0 } : {}),
                    }))
                    setError("")
                  }}
                />
              </div>

              {/* Non-DCR Panel Selection */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="mb-2.5 flex flex-wrap items-center gap-2">
                  <SectionIcon icon={Sun} tone="sky" />
                  <h3 className="text-sm font-medium">Non-DCR Panel Configuration</h3>
                  <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">Without Subsidy</span>
                  {(() => {
                    const panelW = formData.nonDcrPanelSize ? Number.parseFloat(formData.nonDcrPanelSize.replace("W", "")) : 0
                    const quantity = formData.nonDcrPanelQuantity || 0
                    const totalW = panelW * quantity
                    return totalW > 0 ? (
                      <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                        Total: {totalW.toLocaleString()}W
                      </span>
                    ) : null
                  })()}
                </div>
                <div
                  className="grid grid-cols-1 gap-3 sm:gap-4 p-3 sm:p-4 bg-blue-50/50 rounded-lg border border-blue-100 sm:grid-cols-3"
                >
                  <div>
                    <Label>Non-DCR Panel Brand *</Label>
                    <Select
                      value={formData.nonDcrPanelBrand}
                      onValueChange={(v) => updatePanelBrand("nonDcrPanelBrand", v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {panelBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Non-DCR Panel Size *</Label>
                      <Input
                        value={formData.nonDcrPanelSize || ""}
                        onChange={(e) => updatePanelSizeWithAutoQuantity("nonDcrPanelSize", e.target.value)}
                        placeholder={`e.g., ${panelSizesList.join(", ")}`}
                      />
                  </div>
                  <div>
                    <Label>Non-DCR Panel Quantity *</Label>
                      <Input
                        type="number"
                        min="1"
                        max={maxPanelQtyForSide(formData, "nonDcr") || undefined}
                        value={formData.nonDcrPanelQuantity || ""}
                        onChange={(e) => {
                          const raw = Number.parseInt(e.target.value, 10)
                          if (Number.isNaN(raw) || raw < 0) {
                            updateFormData("nonDcrPanelQuantity", 0)
                            return
                          }
                          setFormData((prev) => {
                            const nominalKw = parseNominalKwFromContext(prev)
                            const qty =
                              nominalKw > 0 && prev.nonDcrPanelSize
                                ? clampPanelQuantityToNominalSystemKw(nominalKw, prev.nonDcrPanelSize, raw, {
                                    ...panelQtyCapOptions(prev, "nonDcr"),
                                  })
                                : raw
                            return { ...prev, nonDcrPanelQuantity: qty }
                          })
                        }}
                        placeholder="Enter quantity"
                      />
                      {(() => {
                        const panelW = formData.nonDcrPanelSize
                          ? Number.parseFloat(formData.nonDcrPanelSize.replace("W", ""))
                          : 0
                        const quantity = formData.nonDcrPanelQuantity || 0
                        const totalW = panelW * quantity
                        return totalW > 0 ? (
                          <p className="text-xs text-muted-foreground mt-1 font-medium">
                            Total: {totalW.toLocaleString()}W
                          </p>
                        ) : null
                      })()}
                    </div>
                </div>
                <PanelCapacity2900Or3480Options
                  visible={canUse3480WPanelOption(
                    parseNominalKwFromContext(formData),
                    formData.nonDcrPanelSize,
                  )}
                  allow3480W={Boolean(formData.allowNonDcr3480W)}
                  onChange={(allow) => applyPanelCapacityOption("nonDcr", allow)}
                />
                <PanelPdfRangeOptions
                  panelBrand={formData.nonDcrPanelBrand || ""}
                  selectedKey={formData.pdfNonDcrPanelRangeKey}
                  onChange={(key) => updatePdfPanelRangeKey("pdfNonDcrPanelRangeKey", key)}
                />
              </div>

              {/* Inverter Selection for Both */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Zap} tone="amber" />
                  <h3 className="text-sm font-medium">Inverter Configuration</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <div>
                    <Label>Inverter Type *</Label>
                    <Select value={formData.inverterType} onValueChange={(v) => updateFormData("inverterType", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent>
                        {inverterTypesList.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Inverter Brand *</Label>
                    <Select value={formData.inverterBrand} onValueChange={(v) => updateFormData("inverterBrand", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {inverterBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Inverter Size *</Label>
                    <Input
                      value={formData.inverterSize || ""}
                      onChange={(e) => updateFormData("inverterSize", e.target.value)}
                      placeholder={`e.g., ${inverterSizesList.join(", ")}`}
                    />
                  </div>
                  <div>
                    <Label>Electrical phase *</Label>
                    <Select
                      value={
                        formData.phase === "1-Phase" || formData.phase === "3-Phase"
                          ? formData.phase
                          : "3-Phase"
                      }
                      onValueChange={(v) => {
                        const p = v as "1-Phase" | "3-Phase"
                        setFormData((prev) => {
                          const swap = (s: string | undefined) =>
                            s ? s.replace(/\((1-Phase|3-Phase)\)/, `(${p})`) : s
                          const tataPackage = isTataPanelSelection(prev) || isAsPerTheSetLabel(prev.acdb) || isAsPerTheSetLabel(prev.dcdb)
                          return {
                            ...prev,
                            phase: p,
                            acdb: tataPackage
                              ? DCR_AS_PER_THE_SET
                              : swap(prev.acdb) || defaultAcdbDcdbForPhase(p).acdb,
                            dcdb: tataPackage
                              ? DCR_AS_PER_THE_SET
                              : swap(prev.dcdb) || defaultAcdbDcdbForPhase(p).dcdb,
                          }
                        })
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select phase" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1-Phase">Single phase (1-Phase)</SelectItem>
                        <SelectItem value="3-Phase">Three phase (3-Phase)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Structure Selection for Both */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Box} />
                  <h3 className="text-sm font-medium">Structure Configuration</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <Label>Structure Type</Label>
                    <Select
                      value={formData.structureType || undefined}
                      onValueChange={(v) => updateFormData("structureType", v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent>
                        {structureTypesList.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Structure Size</Label>
                    <Input
                      value={formData.structureSize || ""}
                      onChange={(e) => updateFormData("structureSize", e.target.value)}
                      placeholder={`e.g., ${structureSizesList.join(", ")}`}
                    />
                  </div>
                </div>
              </div>
              </>
              )}

              {/* Meter & Cables for Both */}
              {showBothMeterCables && (
              <>
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Cable} tone="sky" />
                  <h3 className="text-sm font-medium">Meter & Cables</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  <div>
                    <Label>Meter Brand</Label>
                    <Select value={formData.meterBrand || undefined} onValueChange={(v) => updateFormData("meterBrand", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {meterBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>AC Cable Brand</Label>
                    <Select value={formData.acCableBrand || undefined} onValueChange={(v) => updateFormData("acCableBrand", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {cableBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>AC Cable Size</Label>
                    <Select value={formData.acCableSize || undefined} onValueChange={(v) => updateFormData("acCableSize", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select size" />
                      </SelectTrigger>
                      <SelectContent>
                        {cableSizesList.map((size) => (
                          <SelectItem key={size} value={size}>
                            {size}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>DC Cable Brand</Label>
                    <Select value={formData.dcCableBrand} onValueChange={(v) => updateFormData("dcCableBrand", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {cableBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>DC Cable Size</Label>
                    <Select value={formData.dcCableSize} onValueChange={(v) => updateFormData("dcCableSize", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select size" />
                      </SelectTrigger>
                      <SelectContent>
                        {cableSizesList.map((size) => (
                          <SelectItem key={size} value={size}>
                            {size}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* ACDB/DCDB for Both */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Gauge} tone="violet" />
                  <h3 className="text-sm font-medium">ACDB & DCDB</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <Label>ACDB</Label>
                    {isTataPanelPackage ? (
                      <>
                        <Input readOnly disabled className="bg-muted" value={QUOTATION_AS_PER_THE_SET_LABEL} />
                        <p className="text-xs text-muted-foreground mt-1">Included with the Tata package set</p>
                      </>
                    ) : (
                      <Select value={formData.acdb || ""} onValueChange={(v) => updateFormData("acdb", v)}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select ACDB" />
                        </SelectTrigger>
                        <SelectContent>
                          {(() => {
                            // Include current value in options if not already present
                            const allOptions = [...new Set([...acdbOptionsList, formData.acdb].filter(Boolean))]
                            return allOptions.map((option) => (
                              <SelectItem key={option} value={option}>
                                {option}
                              </SelectItem>
                            ))
                          })()}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div>
                    <Label>DCDB</Label>
                    {isTataPanelPackage ? (
                      <>
                        <Input readOnly disabled className="bg-muted" value={QUOTATION_AS_PER_THE_SET_LABEL} />
                        <p className="text-xs text-muted-foreground mt-1">Included with the Tata package set</p>
                      </>
                    ) : (
                      <Select value={formData.dcdb || ""} onValueChange={(v) => updateFormData("dcdb", v)}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select DCDB" />
                        </SelectTrigger>
                        <SelectContent>
                          {(() => {
                            // Include current value in options if not already present
                            const allOptions = [...new Set([...dcdbOptionsList, formData.dcdb].filter(Boolean))]
                            return allOptions.map((option) => (
                              <SelectItem key={option} value={option}>
                                {option}
                              </SelectItem>
                            ))
                          })()}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              </div>

              {/* Earthing Wire for BOTH */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Shield} tone="emerald" />
                  <h3 className="text-sm font-medium">Earthing Wire</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <Label>Earthing wire brand</Label>
                    <Select
                      key={`earthing-brand-both-${resolveEarthingBrandSelectValue(formData.earthingWireBrand)}`}
                      value={resolveEarthingBrandSelectValue(formData.earthingWireBrand)}
                      onValueChange={(v) =>
                        updateFormData(
                          "earthingWireBrand",
                          earthingBrandFromSelectValue(v, formData.earthingWireBrand),
                        )
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={EARTHING_AS_PER_SET_OPTION}>
                          {EARTHING_AS_PER_SET_OPTION}
                        </SelectItem>
                        {EARTHING_WIRE_PRESET_BRANDS.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                        <SelectItem value={EARTHING_BRAND_CUSTOM_VALUE}>Custom…</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      Default is JMP. Choose Polycab or any other brand.
                    </p>
                  </div>
                  {resolveEarthingBrandSelectValue(formData.earthingWireBrand) === EARTHING_BRAND_CUSTOM_VALUE ? (
                    <div>
                      <Label>Custom brand</Label>
                      <Input
                        value={formData.earthingWireBrand || ""}
                        onChange={(e) => updateFormData("earthingWireBrand", e.target.value)}
                        placeholder="e.g. Other brand"
                      />
                    </div>
                  ) : null}
                  <div>
                    <Label>Earthing wire size</Label>
                    <Select
                      key={`earthing-size-both-${resolveEarthingSizeSelectValue(formData.earthingWireSize)}`}
                      value={resolveEarthingSizeSelectValue(formData.earthingWireSize)}
                      onValueChange={(v) =>
                        updateFormData(
                          "earthingWireSize",
                          earthingSizeFromSelectValue(v, formData.earthingWireSize),
                        )
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select size" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={EARTHING_AS_PER_SET_OPTION}>
                          {EARTHING_AS_PER_SET_OPTION}
                        </SelectItem>
                        {EARTHING_WIRE_PRESET_SIZES.map((size) => (
                          <SelectItem key={size} value={size}>
                            {size}
                          </SelectItem>
                        ))}
                        <SelectItem value={EARTHING_SIZE_CUSTOM_VALUE}>Custom…</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      Default is As per Set. Choose 2mm, 4mm, 6mm, or enter any size.
                    </p>
                  </div>
                  {resolveEarthingSizeSelectValue(formData.earthingWireSize) === EARTHING_SIZE_CUSTOM_VALUE ? (
                    <div>
                      <Label>Custom size</Label>
                      <Input
                        value={formData.earthingWireSize || ""}
                        onChange={(e) => updateFormData("earthingWireSize", e.target.value)}
                        placeholder="e.g. 8mm, 10mm"
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Battery Configuration for BOTH - shown when Hybrid Inverter is selected */}
              {showBatteryFields && (
                <div className="border-t border-border/80 pt-3 dark:border-white/10">
                  <div className="flex items-center gap-2 mb-4">
                    <SectionIcon icon={Zap} tone="amber" />
                    <h3 className="text-sm font-medium">Battery Configuration</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    <div>
                      <Label>Hybrid Inverter Model</Label>
                      <Input
                        value={formData.hybridInverter || ""}
                        onChange={(e) => updateFormData("hybridInverter", e.target.value)}
                        placeholder="Enter hybrid inverter model"
                      />
                    </div>
                    <div>
                      <Label>Battery Capacity</Label>
                      <Input
                        value={formData.batteryCapacity || ""}
                        onChange={(e) => updateFormData("batteryCapacity", e.target.value)}
                        placeholder="e.g., 5kWh, 10kWh"
                      />
                    </div>
                    <div>
                      <Label>Battery Price (₹)</Label>
                      <Input
                        type="number"
                        min="0"
                        value={formData.batteryPrice || ""}
                        onChange={(e) => updateFormData("batteryPrice", Number.parseInt(e.target.value) || 0)}
                        placeholder="Enter battery price"
                      />
                    </div>
                  </div>
                  <LithiumBatteryPdfOptions
                    checked={formData.includeLithiumBattery === true}
                    onChange={(checked) => updateFormData("includeLithiumBattery", checked)}
                  />
                </div>
              )}

              {/* Subsidy Information for Both */}
              {showSubsidyFields && (
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <h3 className="text-sm font-medium mb-4">Subsidy Information (for DCR panels)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <Label>Central Subsidy (₹)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={formData.centralSubsidy || ""}
                      onChange={(e) => updateFormData("centralSubsidy", Number.parseInt(e.target.value) || 0)}
                      placeholder="Enter central subsidy amount"
                    />
                  </div>
                  <div>
                    <Label>State Subsidy (₹)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={formData.stateSubsidy || ""}
                      onChange={(e) => updateFormData("stateSubsidy", Number.parseInt(e.target.value) || 0)}
                      placeholder="Enter state subsidy amount"
                    />
                  </div>
                </div>
              </div>
              )}
              </>)}
            </>
          )}

          {/* Standard Product Fields (for DCR, Non-DCR, Hybrid) */}
          {showStandardFields && (
            <>
              {/* DCR Configuration Selector */}
              {showDcrFields && (
                <div className="border-t border-border/80 pt-3 dark:border-white/10">
                  <div className="mb-2.5 flex flex-col gap-2 sm:mb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <SectionIcon icon={List} tone="emerald" />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-medium break-words">DCR Configuration</h3>
                        <p className="text-xs text-muted-foreground">Select a pre-configured DCR system</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setDcrConfigDialogOpen(true)}
                      className="flex w-full items-center justify-center gap-2 dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950 sm:w-auto"
                    >
                      <List className="size-3.5" />
                      <span className="hidden sm:inline">Browse DCR Configurations</span>
                      <span className="sm:hidden">Browse Configurations</span>
                    </Button>
                  </div>
                  {/* Quick Select dropdown removed - use Browse button to select configuration */}
                </div>
              )}

              {/* NON DCR Configuration Selector */}
              {effectiveSystemType === "non-dcr" && (
                <div className="border-t border-border/80 pt-3 dark:border-white/10">
                  <div className="mb-2.5 flex flex-col gap-2 sm:mb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <SectionIcon icon={List} tone="sky" />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-medium break-words">NON DCR Configuration</h3>
                        <p className="text-xs text-muted-foreground">Select a pre-configured NON DCR system</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setNonDcrConfigDialogOpen(true)}
                      className="flex w-full items-center justify-center gap-2 dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950 sm:w-auto"
                    >
                      <List className="size-3.5" />
                      <span className="hidden sm:inline">Browse NON DCR Configurations</span>
                      <span className="sm:hidden">Browse Configurations</span>
                    </Button>
                  </div>
                  {/* Quick Select dropdown removed - use Browse button to select configuration */}
                </div>
              )}

              {/* Panel Selection - visible only after Browse selection (DCR or NON DCR) */}
              {hasSelectedStandardConfig && (
              <>
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="mb-2.5 flex flex-wrap items-center gap-2">
                  <SectionIcon icon={Sun} />
                  <h3 className="text-sm font-medium">Panel Configuration</h3>
                  {(() => {
                    const panelW = formData.panelSize ? Number.parseFloat(formData.panelSize.replace("W", "")) : 0
                    const quantity = formData.panelQuantity || 0
                    const totalW = panelW * quantity
                    return totalW > 0 ? (
                      <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium whitespace-nowrap">
                        Total: {totalW.toLocaleString()}W
                      </span>
                    ) : null
                  })()}
                </div>
                <div
                  className={`grid grid-cols-1 gap-3 sm:gap-4 ${hidePanelQtyForSet ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}
                >
                  <div>
                    <Label>Panel Brand *</Label>
                    <Select value={formData.panelBrand} onValueChange={(v) => updatePanelBrand("panelBrand", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {panelBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Panel Size *</Label>
                    {dcrPackageAsPerSet ? (
                      <>
                        <Input
                          readOnly
                          disabled
                          className="bg-muted"
                          value={tataDcrPanelRangeLabel ?? QUOTATION_AS_PER_THE_SET_LABEL}
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          {tataDcrPanelRangeLabel
                            ? "Panel watt range for the selected Tata DCR package"
                            : "Varies with the selected DCR package set"}
                        </p>
                      </>
                    ) : (
                      <Input
                        value={formData.panelSize || ""}
                        onChange={(e) => updatePanelSizeWithAutoQuantity("panelSize", e.target.value)}
                        placeholder={`e.g., ${panelSizesList.join(", ")}`}
                      />
                    )}
                  </div>
                  {!hidePanelQtyForSet && (
                    <div>
                      <Label>Panel Quantity *</Label>
                      <Input
                        type="number"
                        min="1"
                        max={maxPanelQtyForSide(formData, "primary") || undefined}
                        value={formData.panelQuantity || ""}
                        onChange={(e) => {
                          const text = e.target.value
                          if (text.trim() === "") {
                            setFormData((prev) => ({
                              ...prev,
                              panelQuantity: 0,
                              ...(prev.systemType === "dcr" ? { dcrPanelQuantity: 0 } : {}),
                            }))
                            setError("")
                            return
                          }
                          const raw = Number.parseInt(text, 10)
                          if (Number.isNaN(raw) || raw < 0) return
                          setFormData((prev) => {
                            const nominalKw = parseNominalKwFromContext(prev)
                            const qty =
                              nominalKw > 0 && prev.panelSize && raw > 0
                                ? clampPanelQuantityToNominalSystemKw(nominalKw, prev.panelSize, raw, {
                                    ...panelQtyCapOptions(prev, "primary"),
                                  })
                                : raw
                            return {
                              ...prev,
                              panelQuantity: qty,
                              ...(prev.systemType === "dcr" ? { dcrPanelQuantity: qty } : {}),
                            }
                          })
                          setError("")
                        }}
                        placeholder="Enter quantity"
                      />
                      {(() => {
                        const panelW = formData.panelSize ? parsePanelSizeWatts(formData.panelSize) : 0
                        const quantity = formData.panelQuantity || 0
                        const totalW = panelW * quantity
                        const nominalKw = parseNominalKwFromContext(formData)
                        const maxW =
                          nominalKw > 0
                            ? maxAllowedWattsForNominalSystemKw(nominalKw, panelQtyCapOptions(formData, "primary"))
                            : 0
                        const overMax = maxW > 0 && totalW > maxW
                        return totalW > 0 ? (
                          <p
                            className={`text-xs mt-1 font-medium ${overMax ? "text-destructive" : "text-muted-foreground"}`}
                          >
                            Total: {totalW.toLocaleString()}W
                            {maxW > 0 ? ` (max ${maxW.toLocaleString()}W for ${nominalKw}kW package)` : ""}
                          </p>
                        ) : null
                      })()}
                    </div>
                  )}
                </div>
                <PanelCapacity2900Or3480Options
                  visible={canUse3480WPanelOption(
                    Number.parseFloat(String(formData.structureSize || formData.inverterSize || "").replace(/kW/i, "")),
                    formData.panelSize,
                  )}
                  allow3480W={Boolean(formData.allow3480W)}
                  onChange={(allow) => applyPanelCapacityOption("primary", allow)}
                />
                <PanelPdfRangeOptions
                  panelBrand={formData.panelBrand || ""}
                  selectedKey={formData.pdfPanelRangeKey}
                  onChange={(key) => updatePdfPanelRangeKey("pdfPanelRangeKey", key)}
                />
                <CommercialPdfOptions
                  checked={Boolean(formData.pdfCommercialSet)}
                  onChange={(checked) => {
                    setFormData((prev) => ({
                      ...prev,
                      pdfCommercialSet: checked,
                      ...(checked ? { centralSubsidy: 0, stateSubsidy: 0 } : {}),
                    }))
                    setError("")
                  }}
                />
              </div>

              {/* Inverter Selection */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Zap} tone="amber" />
                  <h3 className="text-sm font-medium">Inverter Configuration</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                  <div>
                    <Label>Inverter Type *</Label>
                    <Select value={formData.inverterType} onValueChange={(v) => updateFormData("inverterType", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent>
                        {inverterTypesList.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Inverter Brand *</Label>
                    {dcrPackageAsPerSet ? (
                      <>
                        <Input
                          readOnly
                          disabled
                          className="bg-muted"
                          value={QUOTATION_AS_PER_THE_SET_LABEL}
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          Varies with the selected DCR package set
                        </p>
                      </>
                    ) : (
                      <Select
                        value={formData.inverterBrand || "Vsole/Xwatt"}
                        onValueChange={(v) => updateFormData("inverterBrand", v)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select brand" />
                        </SelectTrigger>
                        <SelectContent>
                          {inverterBrandsList.map((brand) => (
                            <SelectItem key={brand} value={brand}>
                              {brand}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div>
                    <Label>Inverter Size *</Label>
                    {dcrPackageAsPerSet ? (
                      <>
                        <Input
                          readOnly
                          disabled
                          className="bg-muted"
                          value={QUOTATION_AS_PER_THE_SET_LABEL}
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          Varies with the selected DCR package set
                        </p>
                      </>
                    ) : (
                      <Input
                        value={formData.inverterSize || ""}
                        onChange={(e) => updateFormData("inverterSize", e.target.value)}
                        placeholder={`e.g., ${inverterSizesList.join(", ")}`}
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Structure Selection */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Box} />
                  <h3 className="text-sm font-medium">Structure Configuration</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <Label>Structure Type</Label>
                    <Select
                      value={formData.structureType || undefined}
                      onValueChange={(v) => updateFormData("structureType", v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent>
                        {structureTypesList.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Structure Size</Label>
                    <Input
                      value={formData.structureSize || ""}
                      onChange={(e) => updateFormData("structureSize", e.target.value)}
                      placeholder={`e.g., ${structureSizesList.join(", ")}`}
                    />
                  </div>
                </div>
              </div>
              </>
              )}

              {/* Meter & Cables */}
              {hasSelectedStandardConfig && (
              <>
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Cable} tone="sky" />
                  <h3 className="text-sm font-medium">Meter & Cables</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  <div>
                    <Label>Meter Brand</Label>
                    <Select value={formData.meterBrand || undefined} onValueChange={(v) => updateFormData("meterBrand", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {meterBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>AC Cable Brand</Label>
                    <Select value={formData.acCableBrand || undefined} onValueChange={(v) => updateFormData("acCableBrand", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {cableBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>AC Cable Size</Label>
                    <Select value={formData.acCableSize || undefined} onValueChange={(v) => updateFormData("acCableSize", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select size" />
                      </SelectTrigger>
                      <SelectContent>
                        {cableSizesList.map((size) => (
                          <SelectItem key={size} value={size}>
                            {size}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>DC Cable Brand</Label>
                    <Select value={formData.dcCableBrand} onValueChange={(v) => updateFormData("dcCableBrand", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        {cableBrandsList.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>DC Cable Size</Label>
                    <Select value={formData.dcCableSize} onValueChange={(v) => updateFormData("dcCableSize", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select size" />
                      </SelectTrigger>
                      <SelectContent>
                        {cableSizesList.map((size) => (
                          <SelectItem key={size} value={size}>
                            {size}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* ACDB/DCDB */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Gauge} tone="violet" />
                  <h3 className="text-sm font-medium">ACDB & DCDB</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <Label>ACDB</Label>
                    {isTataPanelPackage ? (
                      <>
                        <Input readOnly disabled className="bg-muted" value={QUOTATION_AS_PER_THE_SET_LABEL} />
                        <p className="text-xs text-muted-foreground mt-1">Included with the Tata package set</p>
                      </>
                    ) : (
                    <Select value={formData.acdb || ""} onValueChange={(v) => updateFormData("acdb", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select ACDB" />
                      </SelectTrigger>
                      <SelectContent>
                        {(() => {
                          // Include current value in options if not already present
                          const allOptions = [...new Set([...acdbOptionsList, formData.acdb].filter(Boolean))]
                          return allOptions.map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))
                        })()}
                      </SelectContent>
                    </Select>
                    )}
                  </div>
                  <div>
                    <Label>DCDB</Label>
                    {isTataPanelPackage ? (
                      <>
                        <Input readOnly disabled className="bg-muted" value={QUOTATION_AS_PER_THE_SET_LABEL} />
                        <p className="text-xs text-muted-foreground mt-1">Included with the Tata package set</p>
                      </>
                    ) : (
                    <Select value={formData.dcdb || ""} onValueChange={(v) => updateFormData("dcdb", v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select DCDB" />
                      </SelectTrigger>
                      <SelectContent>
                        {(() => {
                          // Include current value in options if not already present
                          const allOptions = [...new Set([...dcdbOptionsList, formData.dcdb].filter(Boolean))]
                          return allOptions.map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))
                        })()}
                      </SelectContent>
                    </Select>
                    )}
                  </div>
                </div>
              </div>

              {/* Earthing Wire */}
              <div className="border-t border-border/80 pt-3 dark:border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <SectionIcon icon={Shield} tone="emerald" />
                  <h3 className="text-sm font-medium">Earthing Wire</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <Label>Earthing wire brand</Label>
                    <Select
                      key={`earthing-brand-${resolveEarthingBrandSelectValue(formData.earthingWireBrand)}`}
                      value={resolveEarthingBrandSelectValue(formData.earthingWireBrand)}
                      onValueChange={(v) =>
                        updateFormData(
                          "earthingWireBrand",
                          earthingBrandFromSelectValue(v, formData.earthingWireBrand),
                        )
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select brand" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={EARTHING_AS_PER_SET_OPTION}>
                          {EARTHING_AS_PER_SET_OPTION}
                        </SelectItem>
                        {EARTHING_WIRE_PRESET_BRANDS.map((brand) => (
                          <SelectItem key={brand} value={brand}>
                            {brand}
                          </SelectItem>
                        ))}
                        <SelectItem value={EARTHING_BRAND_CUSTOM_VALUE}>Custom…</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      Default is JMP. Choose Polycab or any other brand.
                    </p>
                  </div>
                  {resolveEarthingBrandSelectValue(formData.earthingWireBrand) === EARTHING_BRAND_CUSTOM_VALUE ? (
                    <div>
                      <Label>Custom brand</Label>
                      <Input
                        value={formData.earthingWireBrand || ""}
                        onChange={(e) => updateFormData("earthingWireBrand", e.target.value)}
                        placeholder="e.g. Other brand"
                      />
                    </div>
                  ) : null}
                  <div>
                    <Label>Earthing wire size</Label>
                    <Select
                      key={`earthing-size-${resolveEarthingSizeSelectValue(formData.earthingWireSize)}`}
                      value={resolveEarthingSizeSelectValue(formData.earthingWireSize)}
                      onValueChange={(v) =>
                        updateFormData(
                          "earthingWireSize",
                          earthingSizeFromSelectValue(v, formData.earthingWireSize),
                        )
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select size" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={EARTHING_AS_PER_SET_OPTION}>
                          {EARTHING_AS_PER_SET_OPTION}
                        </SelectItem>
                        {EARTHING_WIRE_PRESET_SIZES.map((size) => (
                          <SelectItem key={size} value={size}>
                            {size}
                          </SelectItem>
                        ))}
                        <SelectItem value={EARTHING_SIZE_CUSTOM_VALUE}>Custom…</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      Default is As per Set. Choose 2mm, 4mm, 6mm, or enter any size.
                    </p>
                  </div>
                  {resolveEarthingSizeSelectValue(formData.earthingWireSize) === EARTHING_SIZE_CUSTOM_VALUE ? (
                    <div>
                      <Label>Custom size</Label>
                      <Input
                        value={formData.earthingWireSize || ""}
                        onChange={(e) => updateFormData("earthingWireSize", e.target.value)}
                        placeholder="e.g. 8mm, 10mm"
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Battery Configuration for DCR/NON DCR - shown when Hybrid Inverter is selected */}
              {showBatteryFields && (
                <div className="border-t border-border/80 pt-3 dark:border-white/10">
                  <div className="flex items-center gap-2 mb-4">
                    <SectionIcon icon={Zap} tone="amber" />
                    <h3 className="text-sm font-medium">Battery Configuration</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    <div>
                      <Label>Hybrid Inverter Model</Label>
                      <Input
                        value={formData.hybridInverter || ""}
                        onChange={(e) => updateFormData("hybridInverter", e.target.value)}
                        placeholder="Enter hybrid inverter model"
                      />
                    </div>
                    <div>
                      <Label>Battery Capacity</Label>
                      <Input
                        value={formData.batteryCapacity || ""}
                        onChange={(e) => updateFormData("batteryCapacity", e.target.value)}
                        placeholder="e.g., 5kWh, 10kWh"
                      />
                    </div>
                    <div>
                      <Label>Battery Price (₹)</Label>
                      <Input
                        type="number"
                        min="0"
                        value={formData.batteryPrice || ""}
                        onChange={(e) => updateFormData("batteryPrice", Number.parseInt(e.target.value) || 0)}
                        placeholder="Enter battery price"
                      />
                    </div>
                  </div>
                  <LithiumBatteryPdfOptions
                    checked={formData.includeLithiumBattery === true}
                    onChange={(checked) => updateFormData("includeLithiumBattery", checked)}
                  />
                </div>
              )}

              {/* DCR Specific Fields */}
              {showDcrFields && showSubsidyFields && (
                <div className="border-t border-border/80 pt-3 dark:border-white/10">
                  <h3 className="text-sm font-medium mb-4">Subsidy Information</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div>
                      <Label>Central Subsidy (₹)</Label>
                      <Input
                        type="number"
                        min="0"
                        value={formData.centralSubsidy || ""}
                        onChange={(e) => updateFormData("centralSubsidy", Number.parseInt(e.target.value) || 0)}
                        placeholder="Enter central subsidy amount"
                      />
                    </div>
                    <div>
                      <Label>State Subsidy (₹)</Label>
                      <Input
                        type="number"
                        min="0"
                        value={formData.stateSubsidy || ""}
                        onChange={(e) => updateFormData("stateSubsidy", Number.parseInt(e.target.value) || 0)}
                        placeholder="Enter state subsidy amount"
                      />
                    </div>
                  </div>
                </div>
              )}
              </>)}
            </>
          )}

          {/* CUSTOMIZE option commented out - users should use pre-configured systems */}
          {false && showCustomizeFields && (
            <div className="border-t border-border pt-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <SectionIcon icon={Sun} />
                  <h3 className="text-sm font-medium">Custom Panel Configurations</h3>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={addCustomPanel}>
                  <Plus className="w-4 h-4 mr-1" /> Add Panel
                </Button>
              </div>

              {/* CUSTOMIZE option commented out */}
              {false && formData.customPanels && (formData.customPanels?.length ?? 0) > 0 ? (
                <div className="space-y-4">
                  {formData.customPanels?.map((panel, index) => (
                    <div key={index} className="p-4 border border-border rounded-lg relative bg-muted/30">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute top-2 right-2 h-8 w-8 text-destructive"
                        onClick={() => removeCustomPanel(index)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                        <div>
                          <Label>Panel Type</Label>
                          <Select value={panel.type} onValueChange={(v) => updateCustomPanel(index, "type", v)}>
                            <SelectTrigger>
                              <SelectValue placeholder="Select type" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="dcr">DCR</SelectItem>
                              <SelectItem value="non-dcr">Non-DCR</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label>Brand</Label>
                          <Select value={panel.brand} onValueChange={(v) => updateCustomPanel(index, "brand", v)}>
                            <SelectTrigger>
                              <SelectValue placeholder="Select brand" />
                            </SelectTrigger>
                            <SelectContent>
                              {panelBrandsList.map((brand) => (
                                <SelectItem key={brand} value={brand}>
                                  {brand}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label>Size</Label>
                          <Select value={panel.size} onValueChange={(v) => updateCustomPanel(index, "size", v)}>
                            <SelectTrigger>
                              <SelectValue placeholder="Select size" />
                            </SelectTrigger>
                            <SelectContent>
                              {panelSizesList.map((size) => (
                                <SelectItem key={size} value={size}>
                                  {size}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label>Quantity</Label>
                          <Input
                            type="number"
                            min="1"
                            value={panel.quantity || ""}
                            onChange={(e) => updateCustomPanel(index, "quantity", Number.parseInt(e.target.value) || 0)}
                            placeholder="Qty"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground border border-dashed border-border rounded-lg">
                  <p>No custom panels added</p>
                  <Button type="button" variant="link" onClick={addCustomPanel}>
                    Add your first panel configuration
                  </Button>
                </div>
              )}

              {/* CUSTOMIZE option commented out - Show all other fields for customize when panels are added */}
              {false && formData.customPanels && (formData.customPanels?.length ?? 0) > 0 && (
                <>
                  {/* Inverter Selection */}
                  <div className="border-t border-border pt-6 mt-6">
                    <div className="flex items-center gap-2 mb-4">
                      <SectionIcon icon={Zap} tone="amber" />
                      <h3 className="text-sm font-medium">Inverter Configuration</h3>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <Label>Inverter Type</Label>
                        <Select value={formData.inverterType} onValueChange={(v) => updateFormData("inverterType", v)}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                          <SelectContent>
                            {inverterTypesList.map((type) => (
                              <SelectItem key={type} value={type}>
                                {type}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Inverter Brand</Label>
                        <Select
                          value={formData.inverterBrand}
                          onValueChange={(v) => updateFormData("inverterBrand", v)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select brand" />
                          </SelectTrigger>
                          <SelectContent>
                            {inverterBrandsList.map((brand) => (
                              <SelectItem key={brand} value={brand}>
                                {brand}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Inverter Size</Label>
                        <Input
                          value={formData.inverterSize || ""}
                          onChange={(e) => updateFormData("inverterSize", e.target.value)}
                          placeholder={`e.g., ${inverterSizesList.join(", ")}`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Structure Selection */}
                  <div className="border-t border-border pt-6">
                    <div className="flex items-center gap-2 mb-4">
                      <SectionIcon icon={Box} />
                      <h3 className="text-sm font-medium">Structure Configuration</h3>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <Label>Structure Type</Label>
                        <Select
                          value={formData.structureType || undefined}
                          onValueChange={(v) => updateFormData("structureType", v)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                          <SelectContent>
                            {structureTypesList.map((type) => (
                              <SelectItem key={type} value={type}>
                                {type}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Structure Size</Label>
                        <Input
                          value={formData.structureSize || ""}
                          onChange={(e) => updateFormData("structureSize", e.target.value)}
                          placeholder={`e.g., ${structureSizesList.join(", ")}`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Meter & Cables */}
                  <div className="border-t border-border pt-6">
                    <div className="flex items-center gap-2 mb-4">
                      <SectionIcon icon={Cable} tone="sky" />
                      <h3 className="text-sm font-medium">Meter & Cables</h3>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <Label>Meter Brand</Label>
                        <Select value={formData.meterBrand || undefined} onValueChange={(v) => updateFormData("meterBrand", v)}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select brand" />
                          </SelectTrigger>
                          <SelectContent>
                            {meterBrandsList.map((brand) => (
                              <SelectItem key={brand} value={brand}>
                                {brand}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>AC Cable Brand</Label>
                        <Select value={formData.acCableBrand || undefined} onValueChange={(v) => updateFormData("acCableBrand", v)}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select brand" />
                          </SelectTrigger>
                          <SelectContent>
                            {cableBrandsList.map((brand) => (
                              <SelectItem key={brand} value={brand}>
                                {brand}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>AC Cable Size</Label>
                        <Select value={formData.acCableSize || undefined} onValueChange={(v) => updateFormData("acCableSize", v)}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select size" />
                          </SelectTrigger>
                          <SelectContent>
                            {cableSizesList.map((size) => (
                              <SelectItem key={size} value={size}>
                                {size}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>DC Cable Brand</Label>
                        <Select value={formData.dcCableBrand} onValueChange={(v) => updateFormData("dcCableBrand", v)}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select brand" />
                          </SelectTrigger>
                          <SelectContent>
                            {cableBrandsList.map((brand) => (
                              <SelectItem key={brand} value={brand}>
                                {brand}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>DC Cable Size</Label>
                        <Select value={formData.dcCableSize} onValueChange={(v) => updateFormData("dcCableSize", v)}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select size" />
                          </SelectTrigger>
                          <SelectContent>
                            {cableSizesList.map((size) => (
                              <SelectItem key={size} value={size}>
                                {size}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>

                  {/* ACDB/DCDB */}
                  <div className="border-t border-border pt-6">
                    <div className="flex items-center gap-2 mb-4">
                      <SectionIcon icon={Gauge} tone="violet" />
                      <h3 className="text-sm font-medium">ACDB & DCDB</h3>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <Label>ACDB</Label>
                        {isTataPanelPackage ? (
                          <>
                            <Input readOnly disabled className="bg-muted" value={QUOTATION_AS_PER_THE_SET_LABEL} />
                            <p className="text-xs text-muted-foreground mt-1">Included with the Tata package set</p>
                          </>
                        ) : (
                        <Select value={formData.acdb} onValueChange={(v) => updateFormData("acdb", v)}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select ACDB" />
                          </SelectTrigger>
                          <SelectContent>
                            {acdbOptionsList.map((option) => (
                              <SelectItem key={option} value={option}>
                                {option}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        )}
                      </div>
                      <div>
                        <Label>DCDB</Label>
                        {isTataPanelPackage ? (
                          <>
                            <Input readOnly disabled className="bg-muted" value={QUOTATION_AS_PER_THE_SET_LABEL} />
                            <p className="text-xs text-muted-foreground mt-1">Included with the Tata package set</p>
                          </>
                        ) : (
                        <Select value={formData.dcdb} onValueChange={(v) => updateFormData("dcdb", v)}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select DCDB" />
                          </SelectTrigger>
                          <SelectContent>
                            {dcdbOptionsList.map((option) => (
                              <SelectItem key={option} value={option}>
                                {option}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Subsidy Information for Customize */}
                  {showSubsidyFields && (
                  <div className="border-t border-border pt-6">
                    <h3 className="text-sm font-medium mb-4">Subsidy Information (if applicable)</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <Label>Central Subsidy (₹)</Label>
                        <Input
                          type="number"
                          min="0"
                          value={formData.centralSubsidy || ""}
                          onChange={(e) => updateFormData("centralSubsidy", Number.parseInt(e.target.value) || 0)}
                          placeholder="Enter central subsidy amount"
                        />
                      </div>
                      <div>
                        <Label>State Subsidy (₹)</Label>
                        <Input
                          type="number"
                          min="0"
                          value={formData.stateSubsidy || ""}
                          onChange={(e) => updateFormData("stateSubsidy", Number.parseInt(e.target.value) || 0)}
                          placeholder="Enter state subsidy amount"
                        />
                      </div>
                    </div>
                  </div>
                  )}

                  {/* Battery Configuration for Customize */}
                  <div className="border-t border-border pt-6">
                    <h3 className="text-sm font-medium mb-4">Battery Configuration (Optional)</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <Label>Hybrid Inverter</Label>
                        <Input
                          value={formData.hybridInverter || ""}
                          onChange={(e) => updateFormData("hybridInverter", e.target.value)}
                          placeholder="Enter hybrid inverter model"
                        />
                      </div>
                      <div>
                        <Label>Battery Capacity</Label>
                        <Input
                          value={formData.batteryCapacity || ""}
                          onChange={(e) => updateFormData("batteryCapacity", e.target.value)}
                          placeholder="e.g., 5kWh, 10kWh"
                        />
                      </div>
                      <div>
                        <Label>Battery Price (₹)</Label>
                        <Input
                          type="number"
                          min="0"
                          value={formData.batteryPrice || ""}
                          onChange={(e) => updateFormData("batteryPrice", Number.parseInt(e.target.value) || 0)}
                          placeholder="Enter battery price"
                        />
                      </div>
                    </div>
                    <LithiumBatteryPdfOptions
                      checked={formData.includeLithiumBattery === true}
                      onChange={(checked) => updateFormData("includeLithiumBattery", checked)}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {/* Navigation Buttons - visible only after Browse selection */}
          {(hasSelectedBothConfig || hasSelectedDcrConfig || hasSelectedNonDcrConfig) && (
          <div
            className={cn(
              "flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:justify-between sm:gap-3 dark:border-white/10",
              isModal ? "sticky bottom-0 bg-background/95 pb-1 backdrop-blur dark:bg-[#0f0f0f]/95" : "pt-4 sm:pt-6",
            )}
          >
            <Button
              type="button"
              variant="outline"
              onClick={onBack}
              disabled={isSaving}
              className={cn(
                "w-full sm:w-auto",
                isModal
                  ? "h-9 dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950"
                  : "h-11",
              )}
            >
              <ArrowLeft className="mr-2 size-4" />
              {isModal ? "Cancel" : "Back"}
            </Button>
            <Button
              type="submit"
              disabled={isSaving}
              className={cn(
                "w-full sm:w-auto",
                isModal
                  ? "h-9 bg-gradient-to-r from-orange-500 to-amber-500 text-white hover:from-orange-600 hover:to-amber-600"
                  : "h-11",
              )}
            >
              {isSaving ? "Saving…" : resolvedSubmitLabel}
              {!isModal ? <ArrowRight className="ml-2 size-4" /> : null}
            </Button>
          </div>
          )}
        </form>
      </CardContent>
    </Card>

      {/* DCR Configuration Dialog */}
      {showDcrFields && (
        <DcrConfigDialog
          open={dcrConfigDialogOpen}
          onOpenChange={setDcrConfigDialogOpen}
          onSelect={handleDcrConfigSelect}
        />
      )}

      {/* NON DCR Configuration Dialog */}
      {effectiveSystemType === "non-dcr" && (
        <NonDcrConfigDialog
          open={nonDcrConfigDialogOpen}
          onOpenChange={setNonDcrConfigDialogOpen}
          onSelect={handleNonDcrConfigSelect}
        />
      )}

      {/* BOTH Configuration Dialog */}
      {showBothFields && (
        <BothConfigDialog
          open={bothConfigDialogOpen}
          onOpenChange={setBothConfigDialogOpen}
          onSelect={handleBothConfigSelect}
        />
      )}
    </div>
  )
}
