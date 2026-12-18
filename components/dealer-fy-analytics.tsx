"use client"

import { useEffect, useMemo, useState } from "react"
import { useTheme } from "next-themes"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { FileText, Phone } from "lucide-react"
import type { Quotation } from "@/lib/quotation-context"
import { api } from "@/lib/api"
import {
  AdminAccountsMonthlyPanel,
  currentFyStart,
  fyLabel,
  fyMonths,
  monthKeyOfDate,
  FyPicker,
} from "@/components/admin-overview-ops-panels"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

function FyChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean
  payload?: Array<{ name?: string; value?: number; color?: string }>
  label?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="min-w-[9.5rem] rounded-xl border border-border bg-white px-3 py-2.5 text-xs shadow-lg dark:border-white/12 dark:bg-[#1a1a1a] dark:shadow-none">
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
        {label}
      </p>
      <div className="space-y-1">
        {payload.map((item) => (
          <div key={String(item.name)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
              <span className="size-2 rounded-full" style={{ background: item.color || "#94a3b8" }} />
              {item.name}
            </span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-50">{item.value ?? 0}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

type DealerFyAnalyticsProps = {
  quotations: Quotation[]
  loading?: boolean
  className?: string
}

function statusOf(q: Quotation) {
  return String(q.status || "").toLowerCase()
}

/** FY charts for the logged-in dealer: accounts (pending pay), quotations, approved, calling. */
export function DealerFyAnalytics({ quotations, loading, className }: DealerFyAnalyticsProps) {
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === "dark"
  // Before next-themes mounts, prefer a mid tick that stays readable on dark cards.
  const tickFill = !resolvedTheme ? "#a8a29e" : isDark ? "#e4e4e7" : "#475569"
  const gridStroke = isDark ? "rgba(255,255,255,0.08)" : "#e2e8f0"
  const cursorFill = isDark ? "rgba(255,255,255,0.06)" : "rgba(14,165,233,0.1)"
  const [fyStart, setFyStart] = useState(() => currentFyStart())
  const [callingByMonth, setCallingByMonth] = useState<Record<string, { calls: number; connected: number }>>({})
  const [callingLoading, setCallingLoading] = useState(false)

  const approved = useMemo(
    () => quotations.filter((q) => statusOf(q) === "approved" || statusOf(q) === "completed"),
    [quotations],
  )

  const quotationSeries = useMemo(() => {
    const created = new Map<string, number>()
    const approvedMap = new Map<string, number>()
    for (const q of quotations) {
      const createdAt = q.createdAt ? new Date(q.createdAt) : null
      if (createdAt && !Number.isNaN(createdAt.getTime())) {
        const key = monthKeyOfDate(createdAt)
        created.set(key, (created.get(key) || 0) + 1)
      }
      if (statusOf(q) === "approved" || statusOf(q) === "completed") {
        const at = q.createdAt ? new Date(q.createdAt) : null
        if (at && !Number.isNaN(at.getTime())) {
          const key = monthKeyOfDate(at)
          approvedMap.set(key, (approvedMap.get(key) || 0) + 1)
        }
      }
    }
    return fyMonths(fyStart).map((m) => ({
      label: m.label.replace(/ \d{4}$/, ""),
      key: m.key,
      quotations: created.get(m.key) || 0,
      approved: approvedMap.get(m.key) || 0,
    }))
  }, [quotations, fyStart])

  const callingSeries = useMemo(
    () =>
      fyMonths(fyStart).map((m) => {
        const row = callingByMonth[m.key]
        return {
          label: m.label.replace(/ \d{4}$/, ""),
          key: m.key,
          calls: row?.calls || 0,
          connected: row?.connected || 0,
        }
      }),
    [callingByMonth, fyStart],
  )

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setCallingLoading(true)
      try {
        const months = fyMonths(fyStart)
        const from = `${fyStart}-04-01`
        const to = `${fyStart + 1}-03-31`
        const response = await api.dealers.callingActions.getAll({
          startDate: from,
          endDate: to,
          range: "custom",
          page: 1,
          limit: 500,
        })
        const items = Array.isArray((response as any)?.data)
          ? (response as any).data
          : Array.isArray((response as any)?.items)
            ? (response as any).items
            : Array.isArray(response)
              ? response
              : []
        const map: Record<string, { calls: number; connected: number }> = {}
        for (const m of months) map[m.key] = { calls: 0, connected: 0 }
        for (const raw of items) {
          const at = String(raw?.actionAt || raw?.createdAt || raw?.updatedAt || "")
          const d = at ? new Date(at) : null
          if (!d || Number.isNaN(d.getTime())) continue
          const key = monthKeyOfDate(d)
          if (!map[key]) map[key] = { calls: 0, connected: 0 }
          map[key].calls += 1
          const status = String(raw?.connectionStatus || raw?.status || raw?.action || "").toLowerCase()
          if (status.includes("connect") && !status.includes("not")) map[key].connected += 1
        }
        if (!cancelled) setCallingByMonth(map)
      } catch {
        if (!cancelled) setCallingByMonth({})
      } finally {
        if (!cancelled) setCallingLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [fyStart])

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">Your FY snapshot</p>
          <p className="text-[11px] text-muted-foreground">
            Calling, quotations, approved files, and pending payments · {fyLabel(fyStart)}
          </p>
        </div>
        <FyPicker value={fyStart} onChange={setFyStart} />
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-stretch">
        <AdminAccountsMonthlyPanel
          approvedQuotations={approved}
          fyStart={fyStart}
          onFyChange={setFyStart}
          loading={loading}
          className="flex h-full min-h-0 flex-col"
          tableMaxClassName="max-h-56"
        />

        <Card className="flex h-full min-h-0 min-w-0 flex-col gap-0 overflow-hidden border-sky-200/70 bg-gradient-to-b from-white to-sky-50/30 py-0 dark:border-white/[0.08] dark:bg-[#141414] dark:bg-none">
          <div className="h-1 w-full shrink-0 bg-gradient-to-r from-sky-400 via-cyan-400 to-indigo-400 dark:from-sky-500/70 dark:via-cyan-500/40 dark:to-transparent" />
          <CardHeader className="shrink-0 space-y-1 px-3 pb-1.5 pt-2.5 sm:px-3.5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-indigo-600 text-white shadow-md shadow-sky-300/40 dark:shadow-none">
                <FileText className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-sm dark:text-zinc-50">Quotations · Approved</CardTitle>
                <p className="text-[10px] text-muted-foreground">{fyLabel(fyStart)} month-wise</p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col px-2 pb-2 pt-0 sm:px-3">
            <div className="h-44 w-full min-h-0 lg:h-full lg:min-h-[11rem]">
              <ResponsiveContainer key={`q-${resolvedTheme ?? "pending"}`} width="100%" height="100%">
                <BarChart data={quotationSeries} margin={{ top: 6, right: 8, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: tickFill, fontWeight: 500 }}
                    tickLine={false}
                    axisLine={false}
                    height={28}
                    tickMargin={8}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: tickFill }}
                    width={28}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: cursorFill }}
                    content={<FyChartTooltip />}
                    wrapperStyle={{ outline: "none" }}
                  />
                  <Bar dataKey="quotations" name="Quotations" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="approved" name="Approved" fill="#34d399" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="min-w-0 gap-0 overflow-hidden border-rose-200/70 bg-gradient-to-b from-white to-rose-50/30 py-0 dark:border-white/[0.08] dark:bg-[#141414] dark:bg-none">
        <div className="h-1 w-full bg-gradient-to-r from-rose-400 via-orange-400 to-amber-300 dark:from-rose-500/70 dark:via-orange-500/40 dark:to-transparent" />
        <CardHeader className="space-y-1 px-3 pb-1.5 pt-2.5 sm:px-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-rose-400 to-rose-600 text-white shadow-md shadow-rose-300/40 dark:shadow-none">
              <Phone className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-sm dark:text-zinc-50">Calling · FY</CardTitle>
              <p className="text-[10px] text-muted-foreground">
                {callingLoading ? "Loading calling actions…" : `${fyLabel(fyStart)} · calls vs connected`}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-2 pb-3 pt-0 sm:px-3">
          <div className="h-48 w-full">
            <ResponsiveContainer key={`c-${resolvedTheme ?? "pending"}`} width="100%" height="100%">
              <BarChart data={callingSeries} margin={{ top: 8, right: 12, left: -8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: tickFill, fontWeight: 500 }}
                  tickLine={false}
                  axisLine={false}
                  height={32}
                  tickMargin={8}
                  interval={0}
                  minTickGap={4}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: tickFill }}
                  width={32}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: cursorFill }}
                  content={<FyChartTooltip />}
                  wrapperStyle={{ outline: "none" }}
                />
                <Bar dataKey="calls" name="Calls" fill="#fb7185" radius={[4, 4, 0, 0]} />
                <Bar dataKey="connected" name="Connected" fill="#34d399" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
