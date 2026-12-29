export type PricingPdfScope = "dcr" | "nonDcr" | "both"

export const PRICING_PDF_SCOPE_OPTIONS: ReadonlyArray<{
  value: PricingPdfScope
  label: string
  shortLabel: string
}> = [
  { value: "dcr", label: "DCR package prices", shortLabel: "DCR" },
  { value: "nonDcr", label: "Non-DCR package prices", shortLabel: "Non-DCR" },
  { value: "both", label: "Pricings (DCR + Non DCR)", shortLabel: "DCR + Non DCR" },
]
