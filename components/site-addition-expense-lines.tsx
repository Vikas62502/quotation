"use client"

import { Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { SiteAdditionExpenseStage } from "@/lib/site-addition-expenses"
import { SITE_ADDITION_STAGE_LABELS } from "@/lib/site-addition-expenses"

export type SiteAdditionDraftLine = {
  id: string
  description: string
  amount: string
  proofFile?: File | null
  proofName?: string
  proofUrl?: string
}

type Props = {
  stage: SiteAdditionExpenseStage
  lines: SiteAdditionDraftLine[]
  onChange: (lines: SiteAdditionDraftLine[]) => void
  disabled?: boolean
  className?: string
  /** Overrides the default “cost of site” copy. */
  heading?: string
  hint?: string
}

export function newSiteAdditionDraftLine(): SiteAdditionDraftLine {
  return {
    id: `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    description: "",
    amount: "",
  }
}

/** Compact extra-expense editor for Installation / Metering / Final confirmation. */
export function SiteAdditionExpenseLinesEditor({
  stage,
  lines,
  onChange,
  disabled,
  className,
  heading,
  hint,
}: Props) {
  return (
    <div className={`space-y-2 rounded-md border border-border/60 p-3 ${className || ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Label className="text-xs font-medium">
            {heading || `Extra expenses — ${SITE_ADDITION_STAGE_LABELS[stage]}`}
          </Label>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {hint ||
              "Sent to Accounts → Expenses for verification. Added to the cost of site only after Accounts approves."}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs gap-1"
          disabled={disabled}
          onClick={() => onChange([...lines, newSiteAdditionDraftLine()])}
        >
          <Plus className="w-3.5 h-3.5" />
          Add expense
        </Button>
      </div>
      {lines.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">No extra expenses added.</p>
      ) : (
        <div className="space-y-1.5">
          <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_9rem_2rem] gap-2 text-[11px] text-muted-foreground">
            <span>Description</span>
            <span>Amount (₹)</span>
            <span>Proof</span>
            <span />
          </div>
          {lines.map((line) => (
            <div
              key={line.id}
              className="grid grid-cols-[minmax(0,1fr)_5.5rem_9rem_2rem] gap-2 items-center"
            >
              <Input
                className="h-9 text-sm"
                placeholder="e.g. Extra cable, transport"
                value={line.description}
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    lines.map((row) =>
                      row.id === line.id ? { ...row, description: e.target.value } : row,
                    ),
                  )
                }
              />
              <Input
                className="h-9 text-sm"
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                value={line.amount}
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    lines.map((row) =>
                      row.id === line.id ? { ...row, amount: e.target.value } : row,
                    ),
                  )
                }
              />
              <Input
                type="file"
                accept="image/*,.pdf,.heic,.heif,application/pdf"
                className="h-9 text-[11px] px-1"
                disabled={disabled}
                title={line.proofFile?.name || line.proofName || "Upload image or PDF"}
                onChange={(e) => {
                  const file = e.target.files?.[0] || null
                  onChange(
                    lines.map((row) =>
                      row.id === line.id
                        ? { ...row, proofFile: file, proofName: file?.name || row.proofName }
                        : row,
                    ),
                  )
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 text-muted-foreground"
                disabled={disabled}
                onClick={() => onChange(lines.filter((row) => row.id !== line.id))}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
