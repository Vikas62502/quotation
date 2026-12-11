"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { api, ApiError, apiErrorToUserMessage } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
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
  parseMetaLeadSyncResponse,
  type MetaLeadAdLead,
  type MetaLeadForm,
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
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [permissionDenied, setPermissionDenied] = useState(false)
  const [syncResult, setSyncResult] = useState<MetaLeadSyncResult | null>(null)
  const [detailLead, setDetailLead] = useState<MetaLeadAdLead | null>(null)
  const leadsRequestRef = useRef(0)
  const selectedFormIdRef = useRef(selectedFormId)
  selectedFormIdRef.current = selectedFormId

  const visibleLeads = useMemo(
    () => leads.filter((lead) => metaLeadMatchesSearch(lead, search)),
    [leads, search],
  )

  const loadLeads = useCallback(
    async (formId: string, nextPage: number, nextLimit: number) => {
      if (!formId) {
        setLeads([])
        return
      }
      const requestId = ++leadsRequestRef.current
      setLoadingLeads(true)
      try {
        const response = await api.metaLeadAds.getFormLeads(formId, { page: nextPage, limit: nextLimit })
        if (requestId !== leadsRequestRef.current) return
        const parsed = parseMetaLeadFormLeadsResponse(response)
        setLeads(parsed.leads)
        setPagination(parsed.pagination)
        setError(null)
        setPermissionDenied(false)
      } catch (err) {
        if (requestId !== leadsRequestRef.current) return
        setLeads([])
        if (isMetaLeadPermissionError(err)) {
          setPermissionDenied(true)
          setError(null)
        } else {
          setError(errorMessage(err))
        }
      } finally {
        if (requestId === leadsRequestRef.current) setLoadingLeads(false)
      }
    },
    [],
  )

  const loadOverview = useCallback(
    async (preferredFormId?: string) => {
      setLoadingStatus(true)
      setError(null)
      try {
        const [authResponse, formsResponse] = await Promise.all([
          api.metaLeadAds.getPageAuth(),
          api.metaLeadAds.getLeadForms(),
        ])
        const nextAuth = parseMetaLeadPageAuthResponse(authResponse)
        const nextForms = parseMetaLeadFormsResponse(formsResponse).forms
        setPageAuth(nextAuth)
        setForms(nextForms)
        setPermissionDenied(false)
        const preferred = preferredFormId && nextForms.some((form) => form.id === preferredFormId)
          ? preferredFormId
          : nextForms[0]?.id || ""
        setSelectedFormId(preferred)
        return preferred
      } catch (err) {
        setPageAuth(null)
        setForms([])
        setSelectedFormId("")
        setLeads([])
        if (isMetaLeadPermissionError(err)) {
          setPermissionDenied(true)
        } else {
          setError(errorMessage(err))
        }
        return ""
      } finally {
        setLoadingStatus(false)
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

  const handleSelectForm = (formId: string) => {
    setSearch("")
    setPage(1)
    setSelectedFormId(formId)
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
      const nextFormId = await loadOverview(selectedFormIdRef.current)
      if (nextFormId) {
        setPage(1)
        await loadLeads(nextFormId, 1, limit)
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
      <div className="flex items-center gap-2 rounded-2xl border border-sky-100 bg-white/80 px-4 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading session…
      </div>
    )
  }

  if (!isAuthenticated || !allowed || permissionDenied) {
    return (
      <Card className="rounded-2xl border-rose-200/80 bg-gradient-to-b from-white to-rose-50/50 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base text-rose-950">Meta Lead Ads unavailable</CardTitle>
          <CardDescription>
            This section is available to Admin and HR users. Reports-only access cannot open Meta Lead Ads.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const totalPages = Math.max(pagination.totalPages, 0)
  const canGoPrev = page > 1 && !loadingLeads
  const canGoNext = totalPages > 0 && page < totalPages && !loadingLeads

  return (
    <div className="space-y-4">
      <Card className="rounded-2xl border-sky-200/80 bg-gradient-to-b from-white to-sky-50/50 shadow-sm">
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-base text-sky-950">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-sky-200 bg-sky-100">
                  <Megaphone className="h-4 w-4 text-sky-700" />
                </span>
                Meta Lead Ads
              </CardTitle>
              <CardDescription className="mt-1">
                View locally stored Meta leads and sync the latest submissions from the connected page.
              </CardDescription>
            </div>
            <Button type="button" className="w-full gap-2 sm:w-auto" disabled={syncing || loadingStatus} onClick={() => void handleSync()}>
              {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {syncing ? "Syncing…" : "Sync Leads"}
            </Button>
          </div>
          <MetaPageAuthStatus status={pageAuth} loading={loadingStatus} />
          {syncResult ? (
            <p className="text-xs text-muted-foreground">
              Last sync: fetched {syncResult.fetched}, inserted {syncResult.inserted}, updated {syncResult.updated}, failed {syncResult.failed}.
            </p>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <div className="flex flex-col gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-rose-800">{error}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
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
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading Meta lead forms…
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Lead forms</p>
                <MetaLeadFormList
                  forms={forms}
                  selectedFormId={selectedFormId}
                  onSelect={handleSelectForm}
                  disabled={syncing}
                />
              </div>
              <div className="min-w-0 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search this page by name, phone, email, campaign, or ad"
                      className="h-9 pl-8"
                      disabled={!selectedFormId}
                    />
                  </div>
                </div>

                {!selectedFormId ? (
                  <p className="rounded-xl border border-dashed border-violet-200 bg-white/70 px-3 py-8 text-center text-sm text-muted-foreground">
                    Select a lead form to view stored leads.
                  </p>
                ) : loadingLeads ? (
                  <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading stored leads…
                  </div>
                ) : (
                  <MetaLeadTable
                    leads={visibleLeads}
                    emptyMessage={
                      search.trim()
                        ? "No leads on this page match the search."
                        : "No stored leads for this form. Sync leads to import them."
                    }
                    onViewDetails={setDetailLead}
                  />
                )}

                {selectedFormId ? (
                  <div className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-muted-foreground">
                      Showing page {pagination.page} of {totalPages} • Total rows: {pagination.total}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        value={String(limit)}
                        onValueChange={(value) => {
                          const nextLimit = Number(value) as MetaLeadPageSize
                          setLimit(nextLimit)
                          setPage(1)
                          setSearch("")
                        }}
                      >
                        <SelectTrigger className="h-8 w-24">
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
                      <Button type="button" size="sm" variant="outline" disabled={!canGoPrev} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                        Previous
                      </Button>
                      <Button type="button" size="sm" variant="outline" disabled={!canGoNext} onClick={() => setPage((current) => current + 1)}>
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

      <MetaLeadDetailDialog lead={detailLead} open={Boolean(detailLead)} onOpenChange={(open) => { if (!open) setDetailLead(null) }} />
    </div>
  )
}
