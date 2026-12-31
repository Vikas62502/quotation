"use client"

import { useCallback, useEffect, useState } from "react"
import { Phone } from "lucide-react"
import { api, apiErrorToUserMessage } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { MotivationalLoaderFallback } from "@/components/motivational-loader"
import { customLeadSourceLabel } from "@/lib/calling-follow-up"
import { DeepcallCallMeta, deepcallRecordingLinks } from "@/components/deepcall/deepcall-call-meta"

type DeepcallReportRow = {
  id: string
  callId: string
  cNumber: string | null
  customerName: string | null
  leadSource: string | null
  nextFollowUpAt: string | null
  followUpStage: number | null
  callStatus: number | null
  talkDuration: number | null
  callDuration: number | null
  callAt: string | null
  receivedAt: string | null
  recordings: Array<{ url: string }>
  agentName: string | null
}

type DeepcallSummaryRow = {
  agentName: string
  totalCalls: number
  connectedCalls: number
  talkSeconds: number
}

type DeepcallAccountAgent = {
  agentId: number
  name: string | null
  status: string | null
  phone: string | null
  dealerId: string | null
  dealerName: string | null
  dealerMobile: string | null
  totalCalls: number
}

type DeepcallAccount = {
  loggedIn: boolean
  userId: string | null
  totalCalls: number
  connectedCalls: number
  countsReady: boolean
  agents: DeepcallAccountAgent[]
}

function parseAccount(payload: unknown): DeepcallAccount | null {
  const outer = asRecord(payload)
  const row = asRecord(outer?.data) || outer
  if (!row) return null
  const agents = Array.isArray(row.agents) ? row.agents : []
  return {
    loggedIn: row.loggedIn === true,
    userId: text(row.userId),
    totalCalls: num(row.totalCalls) ?? 0,
    connectedCalls: num(row.connectedCalls) ?? 0,
    countsReady: row.countsReady === true,
    agents: agents.map((item) => {
      const agent = asRecord(item) || {}
      return {
        agentId: num(agent.agentId) ?? 0,
        name: text(agent.name),
        status: text(agent.status),
        phone: text(agent.phone),
        dealerId: text(agent.dealerId),
        dealerName: text(agent.dealerName),
        dealerMobile: text(agent.dealerMobile),
        totalCalls: num(agent.totalCalls) ?? 0,
      }
    }).filter((agent) => agent.agentId > 0),
  }
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null

const text = (value: unknown): string | null => {
  const next = String(value ?? "").trim()
  return next ? next : null
}

const num = (value: unknown): number | null => {
  const next = Number(value)
  return Number.isFinite(next) ? next : null
}

function parseReports(payload: unknown): { reports: DeepcallReportRow[]; total: number } {
  const row = asRecord(payload)
  const reports = Array.isArray(row?.reports) ? row.reports : []
  const pagination = asRecord(row?.pagination)
  return {
    total: num(pagination?.total) ?? reports.length,
    reports: reports.map((item, index) => {
      const report = asRecord(item) || {}
      const agent = asRecord(report.agent)
      return {
        id: text(report.id) || text(report.callId) || `deepcall-${index}`,
        callId: text(report.callId) || "",
        cNumber: text(report.cNumber),
        customerName: text(report.customerName),
        leadSource: text(report.leadSource) || "deepcall",
        nextFollowUpAt: text(report.nextFollowUpAt),
        followUpStage: num(report.followUpStage),
        callStatus: num(report.callStatus),
        talkDuration: num(report.talkDuration),
        callDuration: num(report.callDuration) ?? num(report.talkDuration),
        callAt: text(report.callAt) || text(report.receivedAt),
        receivedAt: text(report.receivedAt),
        recordings: deepcallRecordingLinks(report.recordings),
        agentName: text(agent?.name) || text(report.agentName),
      }
    }),
  }
}

function parseSummary(payload: unknown): DeepcallSummaryRow[] {
  const row = asRecord(payload)
  const rows = Array.isArray(row?.agents) ? row.agents : Array.isArray(row?.summary) ? row.summary : Array.isArray(payload) ? payload : []
  return rows.map((item) => {
    const agent = asRecord(item) || {}
    const named = asRecord(agent.agent)
    return {
      agentName: text(named?.name) || text(agent.agentName) || text(agent.name) || "DeepCall agent",
      totalCalls: num(agent.totalCalls ?? agent.total_calls) ?? 0,
      connectedCalls: num(agent.connectedCalls ?? agent.connected_calls) ?? 0,
      talkSeconds: num(agent.talkSeconds ?? agent.talk_seconds) ?? 0,
    }
  })
}

function formatWhen(value: string | null) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
}

const DEEPCALL_DEALER_MOBILES = ["9251005606", "7014814733"]
const DEEPCALL_EXCLUDED_DEALER_MOBILES = ["9672120012"]

const lastTen = (value: unknown) => String(value ?? "").replace(/\D/g, "").slice(-10)

const isExcludedDeepcallDealer = (mobile: unknown) =>
  DEEPCALL_EXCLUDED_DEALER_MOBILES.includes(lastTen(mobile))

export function DeepcallReportsPanel({
  from,
  to,
  active,
  dealers = [],
}: {
  from?: string
  to?: string
  active: boolean
  dealers?: Array<{ id: string; name: string; mobile?: string }>
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reports, setReports] = useState<DeepcallReportRow[]>([])
  const [followUpReports, setFollowUpReports] = useState<DeepcallReportRow[]>([])
  const [total, setTotal] = useState(0)
  const [followUpTotal, setFollowUpTotal] = useState(0)
  const [summary, setSummary] = useState<DeepcallSummaryRow[]>([])
  const [account, setAccount] = useState<DeepcallAccount | null>(null)
  const [dealerTab, setDealerTab] = useState("all")

  const dealerTabs = DEEPCALL_DEALER_MOBILES.map((mobile) => {
    const dealer = dealers.find((row) => lastTen(row.mobile) === mobile)
    const agent = account?.agents.find(
      (row) => lastTen(row.dealerMobile) === mobile || (dealer?.id && row.dealerId === dealer.id),
    )
    return {
      mobile,
      dealerId: dealer?.id || agent?.dealerId || "",
      name: dealer?.name || agent?.dealerName || agent?.name || mobile,
    }
  })
  const selectedDealerId = dealerTab === "all" ? "" : dealerTabs.find((tab) => tab.mobile === dealerTab)?.dealerId || ""

  const load = useCallback(async () => {
    if (!active) return
    setLoading(true)
    try {
      const dealerId = selectedDealerId || undefined
      const [reportPayload, followPayload, summaryPayload, accountPayload] = await Promise.all([
        api.deepcall.getReports({ from, to, page: 1, limit: 50, dealerId }),
        api.deepcall.getReports({ followUp: true, page: 1, limit: 50, dealerId }),
        api.deepcall.getReportsSummary({ from, to }),
        api.deepcall.getAccount({ from, to }).catch(() => null),
      ])
      const parsed = parseReports(reportPayload)
      const followParsed = parseReports(followPayload)
      setReports(parsed.reports)
      setFollowUpReports(followParsed.reports)
      setTotal(parsed.total)
      setFollowUpTotal(followParsed.total)
      setSummary(parseSummary(summaryPayload))
      setAccount(parseAccount(accountPayload))
      setError(null)
    } catch (err) {
      setError(apiErrorToUserMessage(err))
    } finally {
      setLoading(false)
    }
  }, [active, from, to, selectedDealerId])

  const pullLatest = useCallback(async () => {
    await load()
    try {
      await api.deepcall.sync({ resources: ["call-logs"], days: 2 })
    } catch {
      // Stored reports are already on screen when DeepCall is busy or this login cannot start a sync.
      return
    }
    window.setTimeout(() => {
      void load()
    }, 4000)
  }, [load])

  useEffect(() => {
    void pullLatest()
  }, [pullLatest])

  useEffect(() => {
    if (!active) return
    const refreshTimer = window.setInterval(() => {
      void load()
    }, 30 * 1000)
    const syncTimer = window.setInterval(() => {
      void pullLatest()
    }, 2 * 60 * 1000)
    return () => {
      window.clearInterval(refreshTimer)
      window.clearInterval(syncTimer)
    }
  }, [active, load, pullLatest])

  const calls = account?.totalCalls || summary.reduce((sum, row) => sum + row.totalCalls, 0) || total
  const connected =
    account?.countsReady && account.connectedCalls > 0
      ? account.connectedCalls
      : summary.reduce((sum, row) => sum + row.connectedCalls, 0)
  const followUps = followUpTotal

  const assignDealer = async (agentId: number, dealerId: string) => {
    try {
      await api.deepcall.assignAgentDealer(agentId, dealerId || null)
      await load()
    } catch (err) {
      setError(apiErrorToUserMessage(err))
    }
  }

  return (
    <Card className="gap-0 overflow-hidden border-orange-200/80 py-0 dark:border-white/[0.08]">
      <div className="h-1 w-full bg-gradient-to-r from-orange-400 via-amber-400 to-rose-400" />
      <CardHeader className="p-2.5 pb-2 sm:px-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-orange-400 to-orange-600 text-white">
              <Phone className="size-3.5" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-sm font-semibold text-orange-950 dark:text-zinc-50">DeepCall</CardTitle>
              <CardDescription className="mt-0.5 text-[11px] leading-snug">
                {account?.loggedIn
                  ? `Logged in as ${account.userId || "DeepCall"}. Total calls and the dealer assigned to each DeepCall agent id.`
                  : "DeepCall reports with the customer name and follow-up from calling data."}
              </CardDescription>
            </div>
          </div>
          <Button type="button" variant="outline" className="h-8" onClick={() => void pullLatest()} disabled={loading}>
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-2 px-2.5 pb-2.5 sm:px-3.5">
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: "Calls", value: calls || total },
            { label: "Connected", value: connected },
            { label: "Follow-up", value: followUps },
          ].map((card) => (
            <div key={card.label} className="rounded-lg border border-orange-100 bg-orange-50/70 px-2 py-1.5 dark:border-white/10 dark:bg-[#161616]">
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{card.label}</p>
              <p className="text-sm font-semibold tabular-nums text-orange-950 dark:text-zinc-50">{card.value}</p>
            </div>
          ))}
        </div>
        <div className="native-scroll-x sticky top-0 z-20 -mx-1 flex gap-1.5 bg-white/95 px-1 py-1 dark:bg-[#141414]/95">
          <button
            type="button"
            className={`h-8 shrink-0 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold ${dealerTab === "all" ? "border-orange-400 bg-orange-500 text-white" : "border-orange-100 bg-white text-slate-800 dark:border-white/10 dark:bg-[#161616] dark:text-zinc-50"}`}
            onClick={() => setDealerTab("all")}
          >
            All dealers
          </button>
          {dealerTabs.map((tab) => (
            <button
              key={tab.mobile}
              type="button"
              className={`h-8 shrink-0 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold ${dealerTab === tab.mobile ? "border-orange-400 bg-orange-500 text-white" : "border-orange-100 bg-white text-slate-800 dark:border-white/10 dark:bg-[#161616] dark:text-zinc-50"}`}
              onClick={() => setDealerTab(tab.mobile)}
            >
              {tab.name} · {tab.mobile}
            </button>
          ))}
        </div>
        <div className="native-scroll-xy max-h-[min(68dvh,760px)] space-y-2 pr-0.5">
        {loading && reports.length === 0 ? <MotivationalLoaderFallback label="Loading DeepCall reports" /> : null}
        {error ? <p className="text-xs text-rose-700">{error}</p> : null}
        {account?.agents.length ? (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">DeepCall agents</p>
            {account.agents
              .filter((agent) => !isExcludedDeepcallDealer(agent.dealerMobile) && !isExcludedDeepcallDealer(agent.phone))
              .map((agent) => (
              <div
                key={agent.agentId}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-orange-100 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#161616]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-50">
                    {agent.name || "DeepCall agent"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Agent id {agent.agentId}
                    {agent.status ? ` · ${agent.status}` : ""}
                    {agent.dealerName ? ` · ${agent.dealerName}` : ""}
                    {agent.dealerMobile ? ` · ${agent.dealerMobile}` : ""}
                    {account.countsReady && agent.totalCalls > 0 ? ` · ${agent.totalCalls} calls` : ""}
                  </p>
                </div>
                <label className="ml-auto flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  Dealer
                  <select
                    className="h-8 max-w-[180px] rounded-md border border-orange-100 bg-white px-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#111] dark:text-zinc-50"
                    value={agent.dealerId || ""}
                    onChange={(event) => void assignDealer(agent.agentId, event.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {dealers
                      .filter((dealer) => !isExcludedDeepcallDealer(dealer.mobile))
                      .map((dealer) => (
                      <option key={dealer.id} value={dealer.id}>
                        {dealer.name}
                      </option>
                    ))}
                    {agent.dealerId && !dealers.some((dealer) => dealer.id === agent.dealerId) ? (
                      <option value={agent.dealerId}>{agent.dealerName || agent.dealerId}</option>
                    ) : null}
                  </select>
                </label>
              </div>
            ))}
          </div>
        ) : null}
        {followUpReports.length ? (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">DeepCall follow-up</p>
            {followUpReports.map((report) => (
              <div
                key={`follow-${report.id}`}
                className="rounded-xl border border-l-4 border-sky-200 border-l-sky-500 bg-gradient-to-r from-sky-50/80 to-white px-3 py-2 dark:border-white/10 dark:bg-[#161616] dark:bg-none"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <p className="max-w-full truncate text-sm font-semibold text-slate-900 dark:text-zinc-50">
                    {report.customerName || report.cNumber || "DeepCall"}
                  </p>
                  <Badge variant="outline" className="h-5 shrink-0 border-orange-200 bg-orange-50 px-1.5 text-[10px] text-orange-900">
                    DeepCall
                  </Badge>
                  <Badge variant="outline" className="h-5 shrink-0 border-sky-200 bg-sky-50 px-1.5 text-[10px] text-sky-900">
                    Follow-up
                    {report.followUpStage ? ` ${report.followUpStage}` : ""}
                  </Badge>
                  <span className="ml-auto whitespace-nowrap text-[10.5px] font-medium text-muted-foreground">
                    {formatWhen(report.nextFollowUpAt)}
                  </span>
                </div>
                <p className="truncate text-[11px] text-muted-foreground">
                  {[report.cNumber, report.agentName ? `Agent ${report.agentName}` : null].filter(Boolean).join(" · ")}
                </p>
                <DeepcallCallMeta
                  callId={report.callId}
                  callAt={report.callAt || report.receivedAt}
                  durationSeconds={report.callDuration ?? report.talkDuration}
                  recordings={report.recordings}
                />
              </div>
            ))}
          </div>
        ) : null}
        {!loading && !error && reports.length === 0 ? (
          <p className="py-3 text-center text-xs text-muted-foreground">No DeepCall reports in this range.</p>
        ) : null}
        <div className="space-y-1.5">
          {reports.map((report) => {
            const sourceLabel = customLeadSourceLabel(report.leadSource) || "DeepCall"
            const connectedCall = (report.talkDuration || 0) > 0
            return (
              <div
                key={report.id}
                className="rounded-xl border border-l-4 border-orange-200 border-l-orange-500 bg-gradient-to-r from-orange-50/80 to-white px-3 py-2 dark:border-white/10 dark:bg-[#161616] dark:bg-none"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <p className="max-w-full truncate text-sm font-semibold text-slate-900 dark:text-zinc-50">
                    {report.customerName || report.cNumber || "DeepCall"}
                  </p>
                  <Badge variant="outline" className="h-5 shrink-0 border-orange-200 bg-orange-50 px-1.5 text-[10px] text-orange-900">
                    {sourceLabel}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={
                      connectedCall
                        ? "h-5 shrink-0 border-emerald-200 bg-emerald-50 px-1.5 text-[10px] text-emerald-800"
                        : "h-5 shrink-0 border-rose-200 bg-rose-50 px-1.5 text-[10px] text-rose-800"
                    }
                  >
                    {connectedCall ? "Connected" : "Not connected"}
                  </Badge>
                  {report.nextFollowUpAt ? (
                    <Badge variant="outline" className="h-5 shrink-0 border-sky-200 bg-sky-50 px-1.5 text-[10px] text-sky-900">
                      Follow-up
                      {report.followUpStage ? ` ${report.followUpStage}` : ""}
                    </Badge>
                  ) : null}
                </div>
                <p className="truncate text-[11px] text-muted-foreground">
                  {[report.cNumber, report.agentName ? `Agent ${report.agentName}` : "DeepCall"]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <DeepcallCallMeta
                  callId={report.callId}
                  callAt={report.callAt || report.receivedAt}
                  durationSeconds={report.callDuration ?? report.talkDuration}
                  recordings={report.recordings}
                />
                {report.nextFollowUpAt ? (
                  <p className="text-[11px] text-sky-800 dark:text-sky-200">Follow-up {formatWhen(report.nextFollowUpAt)}</p>
                ) : null}
              </div>
            )
          })}
        </div>
        </div>
      </CardContent>
    </Card>
  )
}
