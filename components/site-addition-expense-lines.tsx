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
}

type Props = {
  stage: SiteAdditionExpenseStage
  lines: SiteAdditionDraftLine[]
  onChange: (lines: SiteAdditionDraftLine[]) => void
  disabled?: boolean
  className?: string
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
}: Props) {
  return (
    <div className={`space-y-2 rounded-md border border-border/60 p-3 ${className || ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Label className="text-xs font-medium">
            Extra expenses — {SITE_ADDITION_STAGE_LABELS[stage]}
          </Label>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Sent to Accounts → Expenses for verification. Added to the cost of site only after Accounts
            approves.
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
        <div className="space-y-2">
          {lines.map((line) => (
            <div
              key={line.id}
              className="grid grid-cols-1 sm:grid-cols-[1fr_120px_auto] gap-2 items-end"
            >
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Description</Label>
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
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Amount (₹)</Label>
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
              </div>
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
