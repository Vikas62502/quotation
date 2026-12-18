"use client"

import { useMemo, type ReactNode } from "react"
import { BadgeCheck, Eye, Gauge, Landmark, Megaphone, Phone, Wallet, Wrench } from "lucide-react"
import type { Quotation } from "@/lib/quotation-context"
import { summarizeQuotationPayment } from "@/lib/dealer-payment-summary"
import { getQuotationApprovalDate } from "@/lib/quotation-approval-date"
import { getQuotationSystemKw, formatOverviewKw } from "@/lib/quotation-system-kw"
import { mergeQuotationProductSources } from "@/lib/merge-quotation-products"
import type { AdminVisitReportRow } from "@/lib/visit-report"
import { buildBankingRows } from "@/lib/admin-banking"
import { getConfirmationStage } from "@/lib/final-confirmation-ui"
import { isQuotationFromAdSource, type QuotationAdSourceLookups } from "@/lib/quotation-ad-source"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

const inr = (amount: number) => `₹${Math.round(amount).toLocaleString("en-IN")}`

/** Compact Indian format for tight tiles/tables: ₹1.74 Cr, ₹38.4 L, ₹9,800. */
const inrCompact = (amount: number) => {
  const n = Math.round(amount)
  const abs = Math.abs(n)
  if (abs >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`
  if (abs >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`
  return `₹${n.toLocaleString("en-IN")}`
}

const MONTH_LABEL = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric" })

/** Indian financial year starts in April: Apr 2026 – Mar 2027 is FY 2026-27 (start year 2026). */
export function currentFyStart(now: Date = new Date()): number {
  return now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
}

export function fyLabel(startYear: number): string {
  return `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`
}

export function fyDateRange(startYear: number): { start: Date; end: Date } {
  return { start: new Date(startYear, 3, 1, 0, 0, 0, 0), end: new Date(startYear + 1, 2, 31, 23, 59, 59, 999) }
}

export function monthKeyOfDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
}

/** April → March of the FY. Months after today are left out for the running year. */
export function fyMonths(startYear: number, now: Date = new Date()): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = []
  for (let i = 0; i < 12; i += 1) {
    const monthDate = new Date(startYear, 3 + i, 1)
    if (monthDate.getTime() > now.getTime()) break
    out.push({ key: monthKeyOfDate(monthDate), label: MONTH_LABEL.format(monthDate) })
  }
  return out
}

type MonthRow = {
  key: string
  label: string
  count: number
  kw: number
  subtotal: number
  received: number
  remaining: number
}

/** Compact financial-year selector shown inside each month-wise card. */
export function FyPicker({ value, onChange }: { value: number; onChange?: (fyStart: number) => void }) {
  if (!onChange) return null
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger
        size="sm"
        aria-label="Financial year"
        className="h-7 w-auto min-w-0 shrink-0 gap-1 bg-white px-2 text-[11px] font-semibold dark:border-white/10 dark:bg-[#1a1a1a]"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {[0, 1, 2, 3].map((offset) => {
          const year = currentFyStart() - offset
          return (
            <SelectItem key={year} value={String(year)}>
              FY {fyLabel(year).replace(/^FY\s*/, "")}
              {offset === 0 ? " (current)" : ""}
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}

/** Accounts snapshot by approval month: capacity, subtotal, money received and still pending. */
export function AdminAccountsMonthlyPanel({
  approvedQuotations,
  fyStart,
  onFyChange,
  loading,
  className,
  tableMaxClassName = "max-h-[28rem]",
}: {
  /** Unique-customer approved quotations. */
  approvedQuotations: Quotation[]
  fyStart: number
  onFyChange?: (fyStart: number) => void
  loading?: boolean
  className?: string
  /** Scroll area height for the month table (e.g. max-h-56). */
  tableMaxClassName?: string
}) {
  const { rows, totals } = useMemo(() => {
    const byMonth = new Map<string, MonthRow>()
    for (const q of approvedQuotations) {
      const date = getQuotationApprovalDate(q) ?? (q.createdAt ? new Date(q.createdAt) : null)
      if (!date || Number.isNaN(date.getTime())) continue
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
      const row =
        byMonth.get(key) ??
        ({
          key,
          label: MONTH_LABEL.format(new Date(date.getFullYear(), date.getMonth(), 1)),
          count: 0,
          kw: 0,
          subtotal: 0,
          received: 0,
          remaining: 0,
        } satisfies MonthRow)
      const payment = summarizeQuotationPayment(q)
      row.count += 1
      row.kw += getQuotationSystemKw({ ...q, products: mergeQuotationProductSources(q) })
      row.subtotal += payment.subtotal
      row.received += payment.paidAmount
      row.remaining += payment.remainingAmount
      byMonth.set(key, row)
    }
    // Most recent month first.
    const sorted = fyMonths(fyStart)
      .map(
        (m) =>
          byMonth.get(m.key) ?? { key: m.key, label: m.label, count: 0, kw: 0, subtotal: 0, received: 0, remaining: 0 },
      )
      .reverse()
    const totals = sorted.reduce(
      (acc, r) => ({
        count: acc.count + r.count,
        kw: acc.kw + r.kw,
        subtotal: acc.subtotal + r.subtotal,
        received: acc.received + r.received,
        remaining: acc.remaining + r.remaining,
      }),
      { count: 0, kw: 0, subtotal: 0, received: 0, remaining: 0 },
    )
    return { rows: sorted, totals }
  }, [approvedQuotations, fyStart])

  return (
    <Card
      className={cn(
        "min-w-0 gap-0 overflow-hidden border-emerald-200/70 bg-gradient-to-b from-white to-emerald-50/30 py-0",
        "dark:border-white/[0.08] dark:bg-[#141414] dark:bg-none",
        className,
      )}
    >
      <div className="h-1 w-full bg-gradient-to-r from-emerald-400 via-teal-400 to-sky-400 dark:from-emerald-500/70 dark:via-teal-500/40 dark:to-transparent" />
      <CardHeader className="space-y-2 px-3 pb-2 pt-2.5 sm:px-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 text-white shadow-md shadow-emerald-300/50 dark:bg-emerald-500/20 dark:shadow-none dark:ring-1 dark:ring-emerald-400/30">
            <Wallet className="h-3.5 w-3.5 dark:text-emerald-200" />
          </div>
          <div className="min-w-0">
            <CardTitle className="text-sm dark:text-zinc-50">Accounts · Month wise</CardTitle>
            <p className="text-[10px] text-muted-foreground">{fyLabel(fyStart)} · Apr – Mar</p>
          </div>
          <div className="ml-auto shrink-0">
            <FyPicker value={fyStart} onChange={onFyChange} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <SummaryTile label="Capacity" value={formatOverviewKw(totals.kw)} tone="amber" />
          <SummaryTile label="Subtotal" value={inrCompact(totals.subtotal)} title={inr(totals.subtotal)} tone="sky" />
          <SummaryTile label="Received" value={inrCompact(totals.received)} title={inr(totals.received)} tone="emerald" />
          <SummaryTile label="Remaining" value={inrCompact(totals.remaining)} title={inr(totals.remaining)} tone="rose" />
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col pb-3">
        {loading && totals.count === 0 ? (
          <div className="space-y-2" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-8 animate-pulse rounded-lg bg-emerald-50 dark:bg-white/5" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground dark:border-white/10">
            No approved quotations yet.
          </p>
        ) : (
          <div
            className={cn(
              "min-h-0 flex-1 overflow-auto rounded-xl border border-emerald-100 bg-white/80 dark:border-white/[0.08] dark:bg-[#101010]",
              tableMaxClassName,
            )}
          >
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 z-10 bg-emerald-50 text-[10px] uppercase tracking-[0.08em] text-emerald-900/80 dark:bg-[#1a1a1a] dark:text-zinc-400">
                <tr>
                  <th className="px-3 py-1.5 text-left font-semibold">Month</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Files</th>
                  <th className="px-2 py-2 text-right font-semibold">kW</th>
                  <th className="px-2 py-2 text-right font-semibold">Subtotal</th>
                  <th className="px-2 py-2 text-right font-semibold">Received</th>
                  <th className="px-3 py-2 text-right font-semibold">Remaining</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {rows.map((r, i) => (
                  <tr
                    key={r.key}
                    className={cn(
                      "border-t border-emerald-50 dark:border-white/[0.05]",
                      i % 2 === 1 && "bg-emerald-50/30 dark:bg-white/[0.02]",
                    )}
                  >
                    <td className="whitespace-nowrap px-2.5 py-1.5 font-semibold text-foreground">{r.label}</td>
                    <td className="px-2 py-1.5 text-right">{r.count}</td>
                    <td className="px-2 py-1.5 text-right text-amber-700 dark:text-amber-300">{formatOverviewKw(r.kw)}</td>
                    <td className="px-2 py-1.5 text-right" title={inr(r.subtotal)}>{inrCompact(r.subtotal)}</td>
                    <td className="px-2 py-1.5 text-right font-medium text-emerald-700 dark:text-emerald-300" title={inr(r.received)}>{inrCompact(r.received)}</td>
                    <td
                      className={cn(
                        "px-3 py-1.5 text-right font-medium",
                        r.remaining > 0
                          ? "text-rose-600 dark:text-rose-300"
                          : "text-emerald-700 dark:text-emerald-300",
                      )}
                      title={inr(r.remaining)}
                    >
                      {inrCompact(r.remaining)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 bg-emerald-50 font-semibold tabular-nums dark:bg-[#1a1a1a]">
                <tr className="border-t border-emerald-200 dark:border-white/10">
                  <td className="px-3 py-1.5">Total</td>
                  <td className="px-2 py-1.5 text-right">{totals.count}</td>
                  <td className="px-2 py-1.5 text-right text-amber-700 dark:text-amber-300">{formatOverviewKw(totals.kw)}</td>
                  <td className="px-2 py-1.5 text-right">{inrCompact(totals.subtotal)}</td>
                  <td className="px-2 py-1.5 text-right text-emerald-700 dark:text-emerald-300">{inrCompact(totals.received)}</td>
                  <td className="px-3 py-1.5 text-right text-rose-600 dark:text-rose-300">{inrCompact(totals.remaining)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const TILE_TONES = {
  amber:
    "border-amber-200 from-amber-50 text-amber-900 dark:border-amber-400/25 dark:from-transparent dark:to-transparent dark:bg-amber-500/10 dark:text-amber-200",
  sky:
    "border-sky-200 from-sky-50 text-sky-900 dark:border-sky-400/25 dark:from-transparent dark:to-transparent dark:bg-sky-500/10 dark:text-sky-200",
  emerald:
    "border-emerald-200 from-emerald-50 text-emerald-900 dark:border-emerald-400/25 dark:from-transparent dark:to-transparent dark:bg-emerald-500/10 dark:text-emerald-200",
  rose:
    "border-rose-200 from-rose-50 text-rose-900 dark:border-rose-400/25 dark:from-transparent dark:to-transparent dark:bg-rose-500/10 dark:text-rose-200",
  violet:
    "border-violet-200 from-violet-50 text-violet-900 dark:border-violet-400/25 dark:from-transparent dark:to-transparent dark:bg-violet-500/10 dark:text-violet-200",
} as const

function SummaryTile({
  label,
  value,
  tone,
  title,
}: {
  label: string
  value: string
  tone: keyof typeof TILE_TONES
  title?: string
}) {
  return (
    <div
      title={title}
      className={cn(
        "min-w-0 rounded-lg border bg-gradient-to-br to-white px-2 py-1 shadow-sm dark:shadow-none",
        TILE_TONES[tone],
      )}
    >
      <p className="text-[9px] font-medium uppercase tracking-wide leading-tight opacity-80 dark:opacity-70">{label}</p>
      <p className="truncate text-[13px] font-semibold tabular-nums">{value}</p>
    </div>
  )
}

type StageDef = { key: string; label: string; bar: string; dot: string }

function StageList({
  stages,
  counts,
  total,
  onStageClick,
}: {
  stages: StageDef[]
  counts: Record<string, number>
  total: number
  onStageClick?: (stageKey: string) => void
}) {
  return (
    <ul className="flex flex-1 flex-col justify-between gap-2">
      {stages.map((s) => {
        const n = counts[s.key] ?? 0
        const pct = total > 0 ? Math.round((n / total) * 100) : 0
        const row = (
          <>
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                <span className={cn("h-2 w-2 shrink-0 rounded-full", s.dot)} />
                <span className="truncate">{s.label}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">
                {n}
                <span className="ml-1 text-[11px] font-normal text-muted-foreground">{pct}%</span>
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted/70">
              <div className={cn("h-full rounded-full transition-all", s.bar)} style={{ width: `${pct}%` }} />
            </div>
          </>
        )
        if (!onStageClick) {
          return (
            <li key={s.key} className="space-y-1">
              {row}
            </li>
          )
        }
        return (
          <li key={s.key}>
            <button
              type="button"
              onClick={() => onStageClick(s.key)}
              className="w-full space-y-1 rounded-lg px-1 py-0.5 text-left transition-colors hover:bg-orange-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 dark:hover:bg-white/[0.06] dark:focus-visible:ring-orange-400/40"
            >
              {row}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

const INSTALL_STAGES: StageDef[] = [
  { key: "pending", label: "Pending", bar: "bg-amber-400", dot: "bg-amber-400" },
  { key: "partial", label: "Partial", bar: "bg-sky-500", dot: "bg-sky-500" },
  { key: "done", label: "Approved", bar: "bg-emerald-500", dot: "bg-emerald-500" },
]

const METER_STAGES: StageDef[] = [
  { key: "processing", label: "Meter Pending", bar: "bg-amber-400", dot: "bg-amber-400" },
  { key: "approved", label: "Meter in Discom", bar: "bg-sky-500", dot: "bg-sky-500" },
  { key: "wcc", label: "WCC Pending", bar: "bg-slate-400", dot: "bg-slate-400" },
  { key: "meter_install", label: "Meter Install", bar: "bg-violet-500", dot: "bg-violet-500" },
  { key: "mco", label: "Final Step", bar: "bg-emerald-500", dot: "bg-emerald-500" },
]

function OverviewOpsCard({
  title,
  subtitle,
  icon: Icon,
  accent,
  total,
  children,
  className,
  onOpen,
}: {
  title: string
  subtitle: string
  icon: typeof Wrench
  accent: { strip: string; badge: string; border: string }
  total: number
  children: ReactNode
  className?: string
  onOpen?: () => void
}) {
  return (
    <Card
      className={cn(
        "min-w-0 gap-0 overflow-hidden bg-gradient-to-b from-white py-0",
        "dark:border-white/[0.08] dark:bg-[#141414] dark:bg-none",
        accent.border,
        className,
      )}
    >
      <div className={cn("h-1 w-full bg-gradient-to-r", accent.strip)} />
      <CardHeader className="px-3 pb-2 pt-2.5 sm:px-3.5">
        <button
          type="button"
          disabled={!onOpen}
          onClick={onOpen}
          className={cn(
            "flex w-full items-center justify-between gap-2 rounded-lg text-left",
            onOpen &&
              "transition-colors hover:bg-black/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 dark:hover:bg-white/[0.04] dark:focus-visible:ring-orange-400/40",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <div
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white shadow-md dark:shadow-none dark:ring-1 dark:ring-white/15",
                accent.badge,
              )}
            >
              <Icon className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-sm dark:text-zinc-50">{title}</CardTitle>
              <p className="truncate text-[10px] text-muted-foreground dark:text-zinc-400">{subtitle}</p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-lg font-semibold leading-none tabular-nums dark:text-zinc-50">{total}</p>
            <p className="text-[9px] uppercase tracking-wide text-muted-foreground dark:text-zinc-500">
              files · all time
            </p>
          </div>
        </button>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col px-3 pb-3 sm:px-3.5">{children}</CardContent>
    </Card>
  )
}

export type OverviewInstallationCounts = { pending: number; partial: number; done: number }
export type OverviewMeteringCounts = {
  processing: number
  approved: number
  wcc: number
  meter_install: number
  mco: number
}

/** Installation — counts must match Admin → Installation Pending / Partial / Approved. */
export function AdminInstallationOverviewCard({
  counts,
  className,
  onOpen,
  onStageClick,
}: {
  counts: OverviewInstallationCounts
  className?: string
  onOpen?: () => void
  onStageClick?: (stage: keyof OverviewInstallationCounts) => void
}) {
  const total = counts.pending + counts.partial + counts.done
  return (
    <OverviewOpsCard
      title="Installation"
      subtitle="All time · open Installation tab"
      icon={Wrench}
      total={total}
      className={className}
      onOpen={onOpen}
      accent={{
        strip: "from-orange-400 via-amber-400 to-yellow-300",
        badge: "bg-gradient-to-br from-orange-400 to-orange-600 shadow-orange-300/50",
        border: "border-orange-200/70 to-orange-50/30 dark:border-white/[0.08] dark:to-transparent",
      }}
    >
      <StageList
        stages={INSTALL_STAGES}
        counts={counts}
        total={total}
        onStageClick={onStageClick ? (key) => onStageClick(key as keyof OverviewInstallationCounts) : undefined}
      />
    </OverviewOpsCard>
  )
}

/** Metering — counts must match Admin → Metering process chips. */
export function AdminMeteringOverviewCard({
  counts,
  className,
  onOpen,
  onStageClick,
}: {
  counts: OverviewMeteringCounts
  className?: string
  onOpen?: () => void
  onStageClick?: (stage: keyof OverviewMeteringCounts) => void
}) {
  const total =
    counts.processing + counts.approved + counts.wcc + counts.meter_install + counts.mco
  return (
    <OverviewOpsCard
      title="Metering"
      subtitle="All time · open Metering tab"
      icon={Gauge}
      total={total}
      className={className}
      onOpen={onOpen}
      accent={{
        strip: "from-cyan-400 via-sky-400 to-violet-400",
        badge: "bg-gradient-to-br from-cyan-400 to-sky-600 shadow-sky-300/50",
        border: "border-sky-200/70 to-sky-50/30 dark:border-white/[0.08] dark:to-transparent",
      }}
    >
      <StageList
        stages={METER_STAGES}
        counts={counts}
        total={total}
        onStageClick={onStageClick ? (key) => onStageClick(key as keyof OverviewMeteringCounts) : undefined}
      />
    </OverviewOpsCard>
  )
}

/* ------------------------------------------------------------------ */
/* Month-wise: Banking · Final confirmation · Social media conversion */
/* ------------------------------------------------------------------ */

type MonthlyBuild = { rows: MonthlyRow[]; footer: ReactNode[]; hasData: boolean }

function approvalMonth(q: Quotation): { key: string; label: string } | null {
  const date = getQuotationApprovalDate(q) ?? (q.createdAt ? new Date(q.createdAt) : null)
  if (!date || Number.isNaN(date.getTime())) return null
  return {
    key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
    label: MONTH_LABEL.format(new Date(date.getFullYear(), date.getMonth(), 1)),
  }
}

type MonthlyColumn = { label: string; textClass: string }
type MonthlyRow = { key: string; label: string; values: ReactNode[] }

function MonthlyStatsCard({
  title,
  subtitle,
  icon: Icon,
  accent,
  columns,
  rows,
  footer,
  hasData,
  headerExtra,
  fyPicker,
  loading,
  emptyText,
  className,
  onOpen,
}: {
  title: string
  subtitle: string
  icon: typeof Wrench
  accent: { strip: string; badge: string; border: string; head: string }
  columns: MonthlyColumn[]
  rows: MonthlyRow[]
  /** Financial-year total row. */
  footer?: ReactNode[]
  hasData: boolean
  /** Extra content under the title (e.g. today's summary tiles). */
  headerExtra?: ReactNode
  /** Financial-year selector shown at the top-right of the card. */
  fyPicker?: ReactNode
  loading?: boolean
  emptyText: string
  className?: string
  onOpen?: () => void
}) {
  return (
    <Card
      className={cn(
        "min-w-0 gap-0 overflow-hidden bg-gradient-to-b from-white py-0",
        "dark:border-white/[0.08] dark:bg-[#141414] dark:bg-none",
        accent.border,
        className,
      )}
    >
      <div className={cn("h-1 w-full bg-gradient-to-r", accent.strip)} />
      <CardHeader className="px-3 pb-2 pt-2.5 sm:px-3.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!onOpen}
            onClick={onOpen}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left",
              onOpen &&
                "transition-colors hover:bg-black/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 dark:hover:bg-white/[0.04] dark:focus-visible:ring-orange-400/40",
            )}
          >
            <div
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white shadow-md dark:shadow-none dark:ring-1 dark:ring-white/15",
                accent.badge,
              )}
            >
              <Icon className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-sm dark:text-zinc-50">{title}</CardTitle>
              <p className="truncate text-[10px] text-muted-foreground dark:text-zinc-400">{subtitle}</p>
            </div>
          </button>
          {fyPicker ? <div className="ml-auto shrink-0">{fyPicker}</div> : null}
        </div>
        {headerExtra}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col px-3 pb-3 sm:px-3.5">
        {loading && !hasData ? (
          <div className="space-y-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-8 animate-pulse rounded-lg bg-muted/60 dark:bg-white/5" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="rounded-lg border border-dashed py-5 text-center text-sm text-muted-foreground dark:border-white/10">
            {emptyText}
          </p>
        ) : (
          <div className="max-h-[11.5rem] overflow-auto rounded-xl border bg-white/80 dark:border-white/[0.08] dark:bg-[#101010]">
            <table className="w-full text-[12px]">
              <thead
                className={cn(
                  "sticky top-0 z-10 text-[10px] uppercase tracking-[0.08em]",
                  accent.head,
                  "dark:bg-[#1a1a1a] dark:text-zinc-400",
                )}
              >
                <tr>
                  <th className="px-2.5 py-1.5 text-left font-semibold">Month</th>
                  {columns.map((c) => (
                    <th key={c.label} className="px-1.5 py-1.5 text-right font-semibold last:pr-2.5">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {rows.map((r, i) => (
                  <tr
                    key={r.key}
                    className={cn(
                      "border-t dark:border-white/[0.05]",
                      i % 2 === 1 && "bg-muted/30 dark:bg-white/[0.02]",
                    )}
                  >
                    <td className="px-3 py-1.5 font-semibold text-foreground">{r.label}</td>
                    {r.values.map((v, idx) => (
                      <td
                        key={idx}
                        className={cn("px-1.5 py-1.5 text-right font-medium last:pr-2.5", columns[idx]?.textClass)}
                      >
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {footer ? (
                <tfoot className="sticky bottom-0 z-10 bg-slate-100 font-semibold tabular-nums dark:bg-[#1a1a1a]">
                  <tr className="border-t dark:border-white/10">
                    <td className="px-2.5 py-1.5">Total</td>
                    {footer.map((v, idx) => (
                      <td
                        key={idx}
                        className={cn("px-1.5 py-1.5 text-right last:pr-2.5", columns[idx]?.textClass)}
                      >
                        {v}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}


function fyBuild<T extends { key: string }>(
  fyStart: number,
  map: Map<string, T>,
  zero: (m: { key: string; label: string }) => T,
  toValues: (e: T) => ReactNode[],
  footer: (entries: T[]) => ReactNode[],
): MonthlyBuild {
  // Most recent month first.
  const entries = fyMonths(fyStart)
    .map((m) => map.get(m.key) ?? zero(m))
    .reverse()
  return {
    rows: entries.map((e) => ({
      key: e.key,
      label: (e as unknown as { label: string }).label,
      values: toValues(e),
    })),
    footer: footer(entries),
    hasData: map.size > 0,
  }
}

const sumBy = <T,>(entries: T[], pick: (e: T) => number) => entries.reduce((acc, e) => acc + pick(e), 0)

/** Loan files by bank stage, grouped by approval month of the financial year. */
export function AdminBankingMonthlyCard({
  approvedQuotations,
  fyStart,
  onFyChange,
  loading,
  className,
  onOpen,
}: {
  approvedQuotations: Quotation[]
  fyStart: number
  onFyChange?: (fyStart: number) => void
  loading?: boolean
  className?: string
  onOpen?: () => void
}) {
  type E = { key: string; label: string; pending: number; submitted: number; completed: number; due: number }
  const build = useMemo(() => {
    const map = new Map<string, E>()
    for (const row of buildBankingRows(approvedQuotations)) {
      const m = approvalMonth(row.quotation)
      if (!m) continue
      const entry = map.get(m.key) ?? { ...m, pending: 0, submitted: 0, completed: 0, due: 0 }
      if (row.stage === "pending_bank") entry.pending += 1
      else if (row.stage === "submitted") entry.submitted += 1
      else entry.completed += 1
      entry.due += row.loanRemaining
      map.set(m.key, entry)
    }
    return fyBuild<E>(
      fyStart,
      map,
      (m) => ({ ...m, pending: 0, submitted: 0, completed: 0, due: 0 }),
      (e) => [e.pending, e.submitted, e.completed, inrCompact(e.due)],
      (list) => [
        sumBy(list, (e) => e.pending),
        sumBy(list, (e) => e.submitted),
        sumBy(list, (e) => e.completed),
        inrCompact(sumBy(list, (e) => e.due)),
      ],
    )
  }, [approvedQuotations, fyStart])

  return (
    <MonthlyStatsCard
      fyPicker={<FyPicker value={fyStart} onChange={onFyChange} />}
      title="Banking"
      subtitle={`${fyLabel(fyStart)} · loan files`}
      icon={Landmark}
      loading={loading}
      className={className}
      onOpen={onOpen}
      emptyText="No loan files in banking yet."
      accent={{
        strip: "from-amber-400 via-orange-400 to-rose-300",
        badge: "bg-gradient-to-br from-amber-400 to-orange-600 shadow-amber-300/50",
        border: "border-amber-200/70 to-amber-50/30 dark:border-white/[0.08] dark:to-transparent",
        head: "bg-amber-50 text-amber-900/80 dark:bg-[#1a1a1a] dark:text-zinc-400",
      }}
      columns={[
        { label: "Pending", textClass: "text-amber-700 dark:text-amber-300" },
        { label: "Submitted", textClass: "text-sky-700 dark:text-sky-300" },
        { label: "Done", textClass: "text-emerald-700 dark:text-emerald-300" },
        { label: "Loan due", textClass: "text-rose-600 dark:text-rose-300" },
      ]}
      rows={build.rows}
      footer={build.footer}
      hasData={build.hasData}
    />
  )
}

/** Final confirmation queue vs completed, grouped by approval month of the financial year. */
export function AdminFinalConfirmationMonthlyCard({
  approvedQuotations,
  fyStart,
  onFyChange,
  loading,
  className,
  onOpen,
}: {
  approvedQuotations: Quotation[]
  fyStart: number
  onFyChange?: (fyStart: number) => void
  loading?: boolean
  className?: string
  onOpen?: () => void
}) {
  type E = { key: string; label: string; queue: number; final: number }
  const build = useMemo(() => {
    const map = new Map<string, E>()
    for (const q of approvedQuotations) {
      const stage = getConfirmationStage(q as unknown as Record<string, unknown>)
      if (!stage) continue
      const m = approvalMonth(q)
      if (!m) continue
      const entry = map.get(m.key) ?? { ...m, queue: 0, final: 0 }
      if (stage === "queue") entry.queue += 1
      else entry.final += 1
      map.set(m.key, entry)
    }
    return fyBuild<E>(
      fyStart,
      map,
      (m) => ({ ...m, queue: 0, final: 0 }),
      (e) => [e.queue, e.final, e.queue + e.final],
      (list) => {
        const queue = sumBy(list, (e) => e.queue)
        const final = sumBy(list, (e) => e.final)
        return [queue, final, queue + final]
      },
    )
  }, [approvedQuotations, fyStart])

  return (
    <MonthlyStatsCard
      fyPicker={<FyPicker value={fyStart} onChange={onFyChange} />}
      title="Final confirmation"
      subtitle={`${fyLabel(fyStart)} · documents & closure`}
      icon={BadgeCheck}
      loading={loading}
      className={className}
      onOpen={onOpen}
      emptyText="No files in final confirmation yet."
      accent={{
        strip: "from-emerald-400 via-green-400 to-lime-300",
        badge: "bg-gradient-to-br from-emerald-400 to-green-600 shadow-emerald-300/50",
        border: "border-emerald-200/70 to-emerald-50/30 dark:border-white/[0.08] dark:to-transparent",
        head: "bg-emerald-50 text-emerald-900/80 dark:bg-[#1a1a1a] dark:text-zinc-400",
      }}
      columns={[
        { label: "In process", textClass: "text-amber-700 dark:text-amber-300" },
        { label: "Completed", textClass: "text-emerald-700 dark:text-emerald-300" },
        { label: "Total", textClass: "text-foreground" },
      ]}
      rows={build.rows}
      footer={build.footer}
      hasData={build.hasData}
    />
  )
}

/** Share of approved files that came from Social Media / Meta ad leads, by approval month. */
export function AdminSocialConversionMonthlyCard({
  approvedQuotations,
  lookups,
  fyStart,
  loading,
  className,
}: {
  approvedQuotations: Quotation[]
  lookups: QuotationAdSourceLookups
  fyStart: number
  loading?: boolean
  className?: string
}) {
  type E = { key: string; label: string; total: number; social: number }
  const pct = (social: number, total: number) => (total > 0 ? `${Math.round((social / total) * 100)}%` : "0%")
  const build = useMemo(() => {
    const map = new Map<string, E>()
    for (const q of approvedQuotations) {
      const m = approvalMonth(q)
      if (!m) continue
      const entry = map.get(m.key) ?? { ...m, total: 0, social: 0 }
      entry.total += 1
      if (isQuotationFromAdSource(q, lookups)) entry.social += 1
      map.set(m.key, entry)
    }
    return fyBuild<E>(
      fyStart,
      map,
      (m) => ({ ...m, total: 0, social: 0 }),
      (e) => [e.total, e.social, pct(e.social, e.total)],
      (list) => {
        const total = sumBy(list, (e) => e.total)
        const social = sumBy(list, (e) => e.social)
        return [total, social, pct(social, total)]
      },
    )
  }, [approvedQuotations, lookups, fyStart])

  return (
    <MonthlyStatsCard
      title="Social media conversion"
      subtitle={`${fyLabel(fyStart)} · approved from ad leads`}
      icon={Megaphone}
      loading={loading}
      className={className}
      emptyText="No approved files yet."
      accent={{
        strip: "from-fuchsia-400 via-pink-400 to-violet-400",
        badge: "bg-gradient-to-br from-fuchsia-400 to-pink-600 shadow-pink-300/50",
        border: "border-pink-200/70 to-pink-50/30 dark:border-white/[0.08] dark:to-transparent",
        head: "bg-pink-50 text-pink-900/80 dark:bg-[#1a1a1a] dark:text-zinc-400",
      }}
      columns={[
        { label: "Approved", textClass: "text-foreground" },
        { label: "Social", textClass: "text-pink-700" },
        { label: "Conversion", textClass: "text-emerald-700" },
      ]}
      rows={build.rows}
      footer={build.footer}
      hasData={build.hasData}
    />
  )
}

/** Visits by visit month and status for the financial year. `rows === null` means the visits API is unavailable. */
export function AdminVisitorMonthlyCard({
  rows: visitRows,
  fyStart,
  onFyChange,
  loading,
  className,
  onOpen,
}: {
  rows: AdminVisitReportRow[] | null
  fyStart: number
  onFyChange?: (fyStart: number) => void
  loading?: boolean
  className?: string
  onOpen?: () => void
}) {
  type E = { key: string; label: string; total: number; pending: number; approved: number; completed: number; other: number }
  const build = useMemo(() => {
    const map = new Map<string, E>()
    for (const visit of visitRows ?? []) {
      const date = visit.date ? new Date(`${visit.date}T00:00:00`) : null
      if (!date || Number.isNaN(date.getTime())) continue
      const key = monthKeyOfDate(date)
      const entry =
        map.get(key) ??
        {
          key,
          label: MONTH_LABEL.format(new Date(date.getFullYear(), date.getMonth(), 1)),
          total: 0,
          pending: 0,
          approved: 0,
          completed: 0,
          other: 0,
        }
      entry.total += 1
      if (visit.status === "pending") entry.pending += 1
      else if (visit.status === "approved") entry.approved += 1
      else if (visit.status === "completed") entry.completed += 1
      else entry.other += 1
      map.set(key, entry)
    }
    return fyBuild<E>(
      fyStart,
      map,
      (m) => ({ ...m, total: 0, pending: 0, approved: 0, completed: 0, other: 0 }),
      (e) => [e.total, e.pending, e.approved, e.completed, e.other],
      (list) => [
        sumBy(list, (e) => e.total),
        sumBy(list, (e) => e.pending),
        sumBy(list, (e) => e.approved),
        sumBy(list, (e) => e.completed),
        sumBy(list, (e) => e.other),
      ],
    )
  }, [visitRows, fyStart])

  const todayTiles = useMemo(() => {
    if (visitRows === null) return null
    const now = new Date()
    const pad = (n: number) => String(n).padStart(2, "0")
    const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    const list = (visitRows ?? []).filter((v) => (v.date || "").slice(0, 10) === todayKey)
    const count = (status: string) => list.filter((v) => v.status === status).length
    return (
      <div className="space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Today</p>
        <div className="grid grid-cols-4 gap-1.5">
          <SummaryTile label="Visits" value={String(list.length)} tone="violet" />
          <SummaryTile label="Pending" value={String(count("pending"))} tone="amber" />
          <SummaryTile label="Approved" value={String(count("approved"))} tone="sky" />
          <SummaryTile label="Done" value={String(count("completed"))} tone="emerald" />
        </div>
      </div>
    )
  }, [visitRows])

  return (
    <MonthlyStatsCard
      fyPicker={<FyPicker value={fyStart} onChange={onFyChange} />}
      title="Visitor"
      subtitle={`${fyLabel(fyStart)} · site visits`}
      icon={Eye}
      loading={loading}
      className={className}
      onOpen={onOpen}
      headerExtra={todayTiles}
      emptyText="Visit data is not available yet."
      accent={{
        strip: "from-violet-400 via-purple-400 to-indigo-400",
        badge: "bg-gradient-to-br from-violet-400 to-violet-600 shadow-violet-300/50",
        border: "border-violet-200/70 to-violet-50/30 dark:border-white/[0.08] dark:to-transparent",
        head: "bg-violet-50 text-violet-900/80 dark:bg-[#1a1a1a] dark:text-zinc-400",
      }}
      columns={[
        { label: "Visits", textClass: "text-foreground" },
        { label: "Pending", textClass: "text-amber-700 dark:text-amber-300" },
        { label: "Approved", textClass: "text-sky-700" },
        { label: "Done", textClass: "text-emerald-700 dark:text-emerald-300" },
        { label: "Other", textClass: "text-rose-600" },
      ]}
      rows={visitRows === null ? [] : build.rows}
      footer={visitRows === null ? undefined : build.footer}
      hasData={visitRows !== undefined && visitRows !== null && visitRows.length > 0}
    />
  )
}

/** Converted files with the social-media share in brackets. */
const convertedCell = (converted: number, social: number): ReactNode => (
  <>
    {converted}
    <span className="ml-1 text-[10px] font-medium text-pink-600">({social})</span>
  </>
)

export type OverviewCallingCounts = { calls: number; connected: number; social: number }

/** Calls by action month for the financial year (+ today's totals) and approved files per month. */
export function AdminCallingMonthlyCard({
  months,
  today,
  approvedQuotations,
  lookups,
  fyStart,
  onFyChange,
  loading,
  className,
  onOpen,
}: {
  /** Per-month call counts keyed `YYYY-MM`; `null` when calling data cannot be loaded for this user. */
  months: Record<string, OverviewCallingCounts> | null
  /** Today's totals; `undefined` while loading, `null` when unavailable. */
  today: OverviewCallingCounts | null | undefined
  approvedQuotations: Quotation[]
  /** Social-lead lookups so approved files can be split into Social vs Calling data. */
  lookups: QuotationAdSourceLookups
  fyStart: number
  onFyChange?: (fyStart: number) => void
  loading?: boolean
  className?: string
  onOpen?: () => void
}) {
  type E = {
    key: string
    label: string
    calls: number
    connected: number
    notConnected: number
    social: number
    converted: number
    socialConverted: number
  }
  const build = useMemo(() => {
    const map = new Map<string, E>()
    const entryFor = (key: string, label: string): E => {
      const existing = map.get(key)
      if (existing) return existing
      const created = { key, label, calls: 0, connected: 0, notConnected: 0, social: 0, converted: 0, socialConverted: 0 }
      map.set(key, created)
      return created
    }
    for (const m of fyMonths(fyStart)) {
      const counts = months?.[m.key]
      if (!counts) continue
      const entry = entryFor(m.key, m.label)
      entry.calls = counts.calls
      entry.connected = counts.connected
      entry.notConnected = Math.max(0, counts.calls - counts.connected)
      entry.social = counts.social ?? 0
    }
    for (const q of approvedQuotations) {
      const m = approvalMonth(q)
      if (!m) continue
      const entry = entryFor(m.key, m.label)
      entry.converted += 1
      if (isQuotationFromAdSource(q, lookups)) entry.socialConverted += 1
    }
    const built = fyBuild<E>(
      fyStart,
      map,
      (m) => ({ ...m, calls: 0, connected: 0, notConnected: 0, social: 0, converted: 0, socialConverted: 0 }),
      (e) => [e.calls, e.connected, e.notConnected, e.social, convertedCell(e.converted, e.socialConverted)],
      (list) => [
        sumBy(list, (e) => e.calls),
        sumBy(list, (e) => e.connected),
        sumBy(list, (e) => e.notConnected),
        sumBy(list, (e) => e.social),
        convertedCell(sumBy(list, (e) => e.converted), sumBy(list, (e) => e.socialConverted)),
      ],
    )
    return { ...built, hasData: built.hasData && Object.keys(months ?? {}).length > 0 }
  }, [months, approvedQuotations, lookups, fyStart])

  const todayTiles =
    today === undefined ? (
      <div className="h-12 animate-pulse rounded-xl bg-rose-50" aria-busy="true" />
    ) : today === null ? null : (
      <div className="space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Today</p>
        <div className="grid grid-cols-4 gap-1.5">
          <SummaryTile label="Called" value={String(today.calls)} tone="rose" />
          <SummaryTile label="Connected" value={String(today.connected)} tone="emerald" />
          <SummaryTile label="Not conn." value={String(Math.max(0, today.calls - today.connected))} tone="amber" />
          <SummaryTile label="Social" value={String(today.social ?? 0)} tone="sky" />
        </div>
      </div>
    )

  return (
    <MonthlyStatsCard
      fyPicker={<FyPicker value={fyStart} onChange={onFyChange} />}
      title="Calling report"
      subtitle={`${fyLabel(fyStart)} · calling + social (converted · social)`}
      icon={Phone}
      loading={loading}
      className={className}
      onOpen={onOpen}
      headerExtra={todayTiles}
      emptyText="Calling data is not available for this account."
      accent={{
        strip: "from-rose-400 via-red-400 to-orange-300",
        badge: "bg-gradient-to-br from-rose-400 to-rose-600 shadow-rose-300/50",
        border: "border-rose-200/70 to-rose-50/30 dark:border-white/[0.08] dark:to-transparent",
        head: "bg-rose-50 text-rose-900/80 dark:bg-[#1a1a1a] dark:text-zinc-400",
      }}
      columns={[
        { label: "Calls", textClass: "text-foreground" },
        { label: "Connected", textClass: "text-emerald-700" },
        { label: "Not conn.", textClass: "text-amber-700" },
        { label: "Social", textClass: "text-pink-700" },
        { label: "Converted", textClass: "text-sky-700" },
      ]}
      rows={months === null ? [] : build.rows}
      footer={months === null ? undefined : build.footer}
      hasData={build.hasData}
    />
  )
}
