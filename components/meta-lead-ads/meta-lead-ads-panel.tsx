"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { api, ApiError, apiErrorToUserMessage } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { MetaLeadDetailDialog } from "@/components/meta-lead-ads/meta-lead-detail-dialog"
import { MetaLeadFormList } from "@/components/meta-lead-ads/meta-lead-form-list"
import { MetaLeadTable } from "@/components/meta-lead-ads/meta-lead-table"
import { MetaPageAuthStatus } from "@/components/meta-lead-ads/meta-page-auth-status"
import {
  META_LEAD_DEFAULT_PAGE_SIZE,
  META_LEAD_PAGE_SIZES,
  canViewMetaLeadAds,
  isMetaLeadPermissionError,
  metaLeadMatchesSearch,
  parseMetaLeadFormLeadsResponse,
  parseMetaLeadFormsResponse,
  parseMetaLeadPageAuthResponse,
  parseMetaLeadFormAssignment,
  parseMetaLeadSyncResponse,
  type MetaLeadAdLead,
  type MetaLeadForm,
  type MetaLeadFormAssignment,
  type MetaLeadPageAuth,
  type MetaLeadPageSize,
  type MetaLeadPagination,
  type MetaLeadSyncResult,
} from "@/lib/meta-lead-ads"
import { Loader2, Megaphone, RefreshCw, Search } from "lucide-react"

function sessionUsername(auth: ReturnType<typeof useAuth>): string {
  return (
    auth.dealer?.username ||
    auth.hrUser?.username ||
    auth.accountManager?.username ||
    auth.visitor?.username ||
    auth.installer?.username ||
    auth.meteringUser?.username ||
    auth.baldev?.username ||
    ""
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.name === "MetaLeadAdsContractError") return error.message
  return apiErrorToUserMessage(error)
}

function sameMetaLead(a: MetaLeadAdLead, b: MetaLeadAdLead): boolean {
  return (
    a.id === b.id &&
    a.metaLeadId === b.metaLeadId &&
    a.fullName === b.fullName &&
    a.phoneNumber === b.phoneNumber &&
    a.email === b.email &&
    a.formName === b.formName &&
    a.campaignName === b.campaignName &&
    a.priority === b.priority &&
    a.assignedDealerId === b.assignedDealerId &&
    a.assignedDealerName === b.assignedDealerName &&
    a.createdTime === b.createdTime &&
    a.updatedAt === b.updatedAt
  )
}

function mergeLeadPage(previous: MetaLeadAdLead[], incoming: MetaLeadAdLead[]): MetaLeadAdLead[] {
  if (previous.length === incoming.length && previous.every((lead, index) => sameMetaLead(lead, incoming[index]))) {
    return previous
  }
  const previousById = new Map(previous.map((lead) => [lead.id, lead]))
  return incoming.map((lead) => {
    const existing = previousById.get(lead.id)
    return existing && sameMetaLead(existing, lead) ? existing : lead
  })
}

function leadSortTime(lead: MetaLeadAdLead): number {
  const value = lead.createdTime || lead.createdAt || lead.updatedAt
  const time = value ? new Date(value).getTime() : 0
  return Number.isFinite(time) ? time : 0
}

function applyLeadDelta(previous: MetaLeadAdLead[], incoming: MetaLeadAdLead[], limit: number): MetaLeadAdLead[] {
  if (!incoming.length) return previous
  const incomingById = new Map(incoming.map((lead) => [lead.id, lead]))
  const previousIds = new Set(previous.map((lead) => lead.id))
  const added = incoming
    .filter((lead) => !previousIds.has(lead.id))
    .sort((left, right) => leadSortTime(right) - leadSortTime(left))
  const updated = previous.map((lead) => {
    const next = incomingById.get(lead.id)
    if (!next || sameMetaLead(lead, next)) return lead
    return next
  })
  const merged = added.length ? [...added, ...updated] : updated
  const unchanged =
    merged.length === previous.length && merged.every((lead, index) => lead === previous[index])
  if (unchanged) return previous
  return merged.length > limit ? merged.slice(0, limit) : merged
}

function sameForms(previous: MetaLeadForm[], incoming: MetaLeadForm[]): boolean {
  return (
    previous.length === incoming.length &&
    previous.every(
      (form, index) =>
        form.id === incoming[index]?.id &&
        form.name === incoming[index]?.name &&
        form.status === incoming[index]?.status,
    )
  )
}

function samePagination(previous: MetaLeadPagination, incoming: MetaLeadPagination): boolean {
  return (
    previous.page === incoming.page &&
    previous.limit === incoming.limit &&
    previous.total === incoming.total &&
    previous.totalPages === incoming.totalPages
  )
}

function isAdminDealerRow(row: Record<string, unknown>, name: string): boolean {
  const username = String(row.username || "")
    .trim()
    .toLowerCase()
  const role = String(row.role || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-")
  if (username === "admin" || role === "admin" || role === "super-admin" || role === "superadmin") return true
  return name.trim().toLowerCase() === "admin user"
}

export function MetaLeadAdsPanel() {
  const auth = useAuth()
  const { toast } = useToast()
  const { authReady, isAuthenticated, role, access } = auth
  const username = sessionUsername(auth)
  const allowed = canViewMetaLeadAds({ role, username, access })

  const [pageAuth, setPageAuth] = useState<MetaLeadPageAuth | null>(null)
  const [forms, setForms] = useState<MetaLeadForm[]>([])
  const [selectedFormId, setSelectedFormId] = useState("")
  const [leads, setLeads] = useState<MetaLeadAdLead[]>([])
  const [pagination, setPagination] = useState<MetaLeadPagination>({
    page: 1,
    limit: META_LEAD_DEFAULT_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  })
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState<MetaLeadPageSize>(META_LEAD_DEFAULT_PAGE_SIZE)
  const [search, setSearch] = useState("")
  const [loadingStatus, setLoadingStatus] = useState(true)
  const [loadingLeads, setLoadingLeads] = useState(false)
  const [refreshingLeads, setRefreshingLeads] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [permissionDenied, setPermissionDenied] = useState(false)
  const [syncResult, setSyncResult] = useState<MetaLeadSyncResult | null>(null)
  const [detailLead, setDetailLead] = useState<MetaLeadAdLead | null>(null)
  const [dealers, setDealers] = useState<Array<{ id: string; name: string; mobile: string }>>([])
  const [assignment, setAssignment] = useState<MetaLeadFormAssignment | null>(null)
  const [pendingDealerIds, setPendingDealerIds] = useState<string[]>([])
  const [formEnabled, setFormEnabled] = useState(false)
  const [savingAssignment, setSavingAssignment] = useState(false)
  const leadsRequestRef = useRef(0)
  const selectedFormIdRef = useRef(selectedFormId)
  const loadedLeadsKeyRef = useRef("")
  const leadsRevisionRef = useRef("")
  const leadsSinceRef = useRef("")
  selectedFormIdRef.current = selectedFormId

  const visibleLeads = useMemo(
    () => leads.filter((lead) => metaLeadMatchesSearch(lead, search)),
    [leads, search],
  )

  const loadLeads = useCallback(
    async (formId: string, nextPage: number, nextLimit: number, options?: { silent?: boolean }) => {
      if (!formId) {
        setLeads([])
        loadedLeadsKeyRef.current = ""
        leadsRevisionRef.current = ""
        leadsSinceRef.current = ""
        return
      }
      const leadsKey = `${formId}:${nextPage}:${nextLimit}`
      const silent = Boolean(options?.silent) && loadedLeadsKeyRef.current === leadsKey
      const requestId = ++leadsRequestRef.current
      if (silent) setRefreshingLeads(true)
      else setLoadingLeads(true)
      try {
        const response = await api.metaLeadAds.getFormLeads(formId, {
          page: nextPage,
          limit: nextLimit,
          revision: silent ? leadsRevisionRef.current || undefined : undefined,
          since: silent && nextPage === 1 ? leadsSinceRef.current || undefined : undefined,
        })
        if (requestId !== leadsRequestRef.current) return
        const parsed = parseMetaLeadFormLeadsResponse(response)
        if (parsed.revision) leadsRevisionRef.current = parsed.revision
        if (parsed.checkedAt) leadsSinceRef.current = parsed.checkedAt
        if (!(silent && parsed.unchanged)) {
          setLeads((previous) => {
            if (!silent) return parsed.leads
            if (parsed.delta) return applyLeadDelta(previous, parsed.leads, nextLimit)
            return mergeLeadPage(previous, parsed.leads)
          })
        }
        setPagination((previous) => (samePagination(previous, parsed.pagination) ? previous : parsed.pagination))
        loadedLeadsKeyRef.current = leadsKey
        setError(null)
        setPermissionDenied(false)
      } catch (err) {
        if (requestId !== leadsRequestRef.current) return
        if (!silent) {
          setLeads([])
          loadedLeadsKeyRef.current = ""
          leadsRevisionRef.current = ""
          leadsSinceRef.current = ""
        }
        if (isMetaLeadPermissionError(err)) {
          setPermissionDenied(true)
          setError(null)
        } else if (!silent) {
          setError(errorMessage(err))
        }
      } finally {
        if (requestId === leadsRequestRef.current) {
          setLoadingLeads(false)
          setRefreshingLeads(false)
        }
      }
    },
    [],
  )

  const loadOverview = useCallback(
    async (preferredFormId?: string, quiet = false) => {
      if (!quiet) setLoadingStatus(true)
      if (!quiet) setError(null)
      try {
        const [authResponse, formsResponse] = await Promise.all([
          api.metaLeadAds.getPageAuth(),
          api.metaLeadAds.getLeadForms(),
        ])
        const nextAuth = parseMetaLeadPageAuthResponse(authResponse)
        const nextForms = parseMetaLeadFormsResponse(formsResponse).forms
        setPageAuth((previous) =>
          previous &&
          previous.configured === nextAuth.configured &&
          previous.authenticated === nextAuth.authenticated &&
          previous.pageName === nextAuth.pageName &&
          previous.pageId === nextAuth.pageId &&
          previous.reason === nextAuth.reason
            ? previous
            : nextAuth,
        )
        setForms((previous) => (sameForms(previous, nextForms) ? previous : nextForms))
        setPermissionDenied(false)
        const preferred = preferredFormId && nextForms.some((form) => form.id === preferredFormId)
          ? preferredFormId
          : nextForms[0]?.id || ""
        setSelectedFormId((current) => (current === preferred ? current : preferred))
        return preferred
      } catch (err) {
        if (!quiet) {
          setPageAuth(null)
          setForms([])
          setSelectedFormId("")
          setLeads([])
        }
        if (isMetaLeadPermissionError(err)) {
          setPermissionDenied(true)
        } else if (!quiet) {
          setError(errorMessage(err))
        }
        return quiet ? preferredFormId || "" : ""
      } finally {
        if (!quiet) setLoadingStatus(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (!authReady || !isAuthenticated || !allowed) return
    void loadOverview()
  }, [authReady, isAuthenticated, allowed, loadOverview])

  useEffect(() => {
    if (!authReady || !isAuthenticated || !allowed || !selectedFormId) return
    void loadLeads(selectedFormId, page, limit)
  }, [authReady, isAuthenticated, allowed, selectedFormId, page, limit, loadLeads])

  useEffect(() => {
    if (!authReady || !isAuthenticated || !allowed) return
    let cancelled = false
    void (async () => {
      try {
        const response = await api.hr.dealers.getAll({ page: 1, limit: 200, isActive: true })
        const raw = Array.isArray(response)
          ? response
          : Array.isArray((response as { dealers?: unknown[] })?.dealers)
            ? (response as { dealers: unknown[] }).dealers
            : Array.isArray((response as { data?: unknown[] })?.data)
              ? (response as { data: unknown[] }).data
              : []
        if (cancelled) return
        setDealers(
          raw
            .map((item) => {
              const row = item && typeof item === "object" ? (item as Record<string, unknown>) : null
              if (!row?.id) return null
              const name = `${String(row.firstName || row.first_name || "")} ${String(row.lastName || row.last_name || "")}`.trim()
              const displayName = name || String(row.username || row.id)
              if (isAdminDealerRow(row, displayName)) return null
              return {
                id: String(row.id),
                name: displayName,
                mobile: String(row.mobile || ""),
              }
            })
            .filter((row): row is { id: string; name: string; mobile: string } => Boolean(row)),
        )
      } catch {
        if (!cancelled) setDealers([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authReady, isAuthenticated, allowed])

  useEffect(() => {
    if (!dealers.length) return
    const allowedIds = new Set(dealers.map((dealer) => dealer.id))
    setPendingDealerIds((prev) => {
      const next = prev.filter((id) => allowedIds.has(id))
      return next.length === prev.length ? prev : next
    })
  }, [dealers, assignment])

  useEffect(() => {
    if (!selectedFormId) {
      setAssignment(null)
      setPendingDealerIds([])
      setFormEnabled(false)
      return
    }
    let cancelled = false
    void api.metaLeadAds
      .getFormAssignment(selectedFormId)
      .then((response) => {
        if (cancelled) return
        const parsed = parseMetaLeadFormAssignment(response)
        setAssignment(parsed)
        setPendingDealerIds(parsed.dealerIds)
        setFormEnabled(parsed.enabled)
      })
      .catch(() => {
        if (cancelled) return
        setAssignment(null)
        setPendingDealerIds([])
        setFormEnabled(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedFormId])

  useEffect(() => {
    if (!authReady || !isAuthenticated || !allowed) return
    const timer = window.setInterval(() => {
      void loadOverview(selectedFormIdRef.current, true)
      const formId = selectedFormIdRef.current
      if (formId) void loadLeads(formId, page, limit, { silent: true })
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [authReady, isAuthenticated, allowed, loadOverview, loadLeads, page, limit])

  const handleSelectForm = (formId: string) => {
    setSearch("")
    setPage(1)
    setLeads([])
    loadedLeadsKeyRef.current = ""
    leadsRevisionRef.current = ""
    leadsSinceRef.current = ""
    setSelectedFormId(formId)
  }

  const handleSaveAssignment = async () => {
    if (!selectedFormId || savingAssignment) return
    setSavingAssignment(true)
    try {
      const form = forms.find((item) => item.id === selectedFormId)
      const response = await api.metaLeadAds.saveFormAssignment(selectedFormId, {
        formName: form?.name || null,
        enabled: formEnabled,
        dealerIds: pendingDealerIds.filter((id) => dealers.some((dealer) => dealer.id === id)),
        activeLimitPerDealer: 1,
      })
      const parsed = parseMetaLeadFormAssignment(response)
      setAssignment(parsed)
      setPendingDealerIds(parsed.dealerIds)
      setFormEnabled(parsed.enabled)
      toast({
        title: "Dealer pool saved",
        description: `Assigned ${parsed.assigned} lead(s) at random to available dealers. ${parsed.unassigned} waiting.`,
      })
      await loadLeads(selectedFormId, page, limit, { silent: true })
    } catch (err) {
      toast({
        title: "Assign failed",
        description: errorMessage(err),
        variant: "destructive",
      })
    } finally {
      setSavingAssignment(false)
    }
  }

  const handleSync = async () => {
    if (syncing) return
    setSyncing(true)
    try {
      const response = await api.metaLeadAds.syncLeads()
      const result = parseMetaLeadSyncResponse(response)
      setSyncResult(result)
      toast({
        title: "Meta leads synced",
        description: `Fetched ${result.fetched}, inserted ${result.inserted}, updated ${result.updated}, failed ${result.failed}.`,
      })
      const nextFormId = await loadOverview(selectedFormIdRef.current, true)
      if (nextFormId) {
        await loadLeads(nextFormId, page, limit, { silent: true })
      }
    } catch (err) {
      if (isMetaLeadPermissionError(err)) {
        setPermissionDenied(true)
      }
      const message =
        err instanceof ApiError && err.code === "META_005"
          ? "Meta lead synchronization is already running."
          : errorMessage(err)
      toast({
        title: "Sync failed",
        description: message,
        variant: "destructive",
      })
    } finally {
      setSyncing(false)
    }
  }

  if (!authReady) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-sky-100 bg-white px-3 py-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading session…
      </div>
    )
  }

  if (!isAuthenticated || !allowed || permissionDenied) {
    return (
      <Card className="gap-0 overflow-hidden rounded-xl border-rose-200/80 bg-white py-0 shadow-sm">
        <div className="h-1 w-full bg-gradient-to-r from-rose-400 to-orange-400" />
        <CardHeader className="p-3 sm:px-4">
          <CardTitle className="text-sm text-rose-950">Meta Lead Ads unavailable</CardTitle>
          <CardDescription className="text-[11px]">
            Available to Admin and HR. Reports-only access cannot open this section.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const totalPages = Math.max(pagination.totalPages, 0)
  const canGoPrev = page > 1 && !loadingLeads
  const canGoNext = totalPages > 0 && page < totalPages && !loadingLeads

  return (
    <div className="space-y-2">
      <Card className="gap-0 overflow-hidden rounded-xl border-sky-200/80 bg-white py-0 shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-sky-400 via-blue-400 to-violet-400" />
        <CardHeader className="space-y-2 border-b border-sky-100/80 p-3 sm:px-4 sm:py-2.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm">
                <Megaphone className="size-3.5" />
              </span>
              <div className="min-w-0">
                <CardTitle className="text-sm text-sky-950 sm:text-base">Meta Lead Ads</CardTitle>
                <CardDescription className="text-[11px] leading-snug">
                  Meta leads auto-sync from the connected page · assign dealers here
                </CardDescription>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 px-3 text-xs text-white hover:from-orange-600 hover:to-amber-600"
              disabled={syncing || loadingStatus}
              onClick={() => void handleSync()}
            >
              {syncing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              {syncing ? "Syncing…" : "Sync Leads"}
            </Button>
          </div>
          <MetaPageAuthStatus status={pageAuth} loading={loadingStatus} />
          {syncResult ? (
            <p className="text-[10px] text-muted-foreground">
              Last sync · fetched {syncResult.fetched} · inserted {syncResult.inserted} · updated {syncResult.updated} ·
              failed {syncResult.failed}
            </p>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-2.5 p-3 sm:px-4 sm:pb-3">
          {error ? (
            <div className="flex flex-col gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-rose-800">{error}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                onClick={() => {
                  void loadOverview(selectedFormId).then((formId) => {
                    if (formId) void loadLeads(formId, page, limit)
                  })
                }}
              >
                Retry
              </Button>
            </div>
          ) : null}

          {loadingStatus ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading Meta lead forms…
            </div>
          ) : (
            <div className="grid gap-2.5 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-800/70">Lead forms</p>
                <MetaLeadFormList
                  forms={forms}
                  selectedFormId={selectedFormId}
                  onSelect={handleSelectForm}
                  disabled={syncing}
                />
              </div>
              <div className="min-w-0 space-y-2">
                {selectedFormId ? (
                  <div className="space-y-2 rounded-lg border border-sky-100 bg-sky-50/40 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold text-sky-950">Dealer pool · random · 1 active lead each</p>
                        <p className="text-[10px] text-muted-foreground">
                          Source Meta · campaign is the form name · questions and priority go to Calling Data
                        </p>
                      </div>
                      <label className="flex items-center gap-1.5 text-[11px] font-medium text-sky-900">
                        <Switch checked={formEnabled} onCheckedChange={setFormEnabled} />
                        Enabled
                      </label>
                    </div>
                    {dealers.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No active dealers loaded.</p>
                    ) : (
                      <div className="grid max-h-40 grid-cols-1 gap-1 overflow-y-auto md:grid-cols-2 xl:grid-cols-3">
                        {dealers.map((dealer) => {
                          const checked = pendingDealerIds.includes(dealer.id)
                          return (
                            <label
                              key={dealer.id}
                              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 ${
                                checked ? "border-sky-300 bg-white shadow-sm" : "border-sky-100 bg-white"
                              }`}
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={() =>
                                  setPendingDealerIds((prev) =>
                                    prev.includes(dealer.id)
                                      ? prev.filter((id) => id !== dealer.id)
                                      : [...prev, dealer.id],
                                  )
                                }
                              />
                              <span className="min-w-0">
                                <span className="block truncate text-[12px] font-semibold text-sky-950">{dealer.name}</span>
                                <span className="block truncate text-[10px] text-muted-foreground">{dealer.mobile}</span>
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sky-100 pt-2">
                      <p className="text-[10px] text-muted-foreground">
                        {assignment
                          ? `Assigned ${assignment.assigned} · waiting ${assignment.unassigned}`
                          : "Save the pool to assign leads"}
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 px-2.5 text-[11px]"
                        disabled={savingAssignment || !formEnabled || pendingDealerIds.length === 0}
                        onClick={() => void handleSaveAssignment()}
                      >
                        {savingAssignment ? "Assigning…" : "Save & assign"}
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="relative min-w-0">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-sky-500/70" />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search name, phone, email, campaign, ad…"
                    className="h-8 border-sky-200/80 bg-white pl-8 text-xs focus-visible:ring-sky-200"
                    disabled={!selectedFormId}
                  />
                </div>

                {!selectedFormId ? (
                  <p className="rounded-lg border border-dashed border-sky-200 bg-sky-50/30 px-3 py-6 text-center text-xs text-muted-foreground">
                    Select a lead form to view stored leads.
                  </p>
                ) : loadingLeads && leads.length === 0 ? (
                  <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" />
                    Loading stored leads…
                  </div>
                ) : (
                  <>
                  {refreshingLeads ? (
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <Loader2 className="size-3.5 animate-spin" />
                      Checking for new leads…
                    </div>
                  ) : null}
                  <MetaLeadTable
                    leads={visibleLeads}
                    emptyMessage={
                      search.trim()
                        ? "No leads on this page match the search."
                        : "No stored leads for this form. Sync leads to import them."
                    }
                    onViewDetails={setDetailLead}
                  />
                  </>
                )}

                {selectedFormId ? (
                  <div className="flex flex-col gap-1.5 text-[11px] sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-muted-foreground">
                      Page {pagination.page}/{totalPages || 0} · {pagination.total} rows
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Select
                        value={String(limit)}
                        onValueChange={(value) => {
                          const nextLimit = Number(value) as MetaLeadPageSize
                          setLimit(nextLimit)
                          setPage(1)
                          setSearch("")
                        }}
                      >
                        <SelectTrigger className="h-7 w-20 text-[11px]">
                          <SelectValue placeholder="Rows" />
                        </SelectTrigger>
                        <SelectContent>
                          {META_LEAD_PAGE_SIZES.map((size) => (
                            <SelectItem key={size} value={String(size)}>
                              {size}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        disabled={!canGoPrev}
                        onClick={() => setPage((current) => Math.max(1, current - 1))}
                      >
                        Prev
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        disabled={!canGoNext}
                        onClick={() => setPage((current) => current + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <MetaLeadDetailDialog
        lead={detailLead}
        open={Boolean(detailLead)}
        onOpenChange={(open) => {
          if (!open) setDetailLead(null)
        }}
      />
    </div>
  )
}
