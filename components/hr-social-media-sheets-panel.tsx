"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { api, ApiError } from "@/lib/api"
import { getRealtime, initRealtime } from "@/lib/realtime"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/hooks/use-toast"
import {
  DEFAULT_SOCIAL_LEADS_SPREADSHEET_ID,
  DEFAULT_SOCIAL_SHEET_TAB_NAMES,
  defaultSheetSourcesForSpreadsheet,
  extractUploadBatchesList,
  extractUploadRowsFromBatchResponse,
  filterSourcesToDiscoveredTabs,
  extractLatestTaggedCallStatus,
  extractSocialFormAnswers,
  extractSocialLeadEmail,
  getSocialLeadStatusDisplay,
  isGoogleSheetsCredentialsPendingError,
  mapHrUploadRowToSocialLead,
  matchSocialSheetUploadBatch,
  normalizeDiscoverTabsResponse,
  normalizeSheetSourcesResponse,
  normalizeSocialLeadsResponse,
  readHrSheetSourcesFromStorage,
  reconcileSheetSourcesWithDiscoveredTabs,
  rowHasTransferFromNotConnected,
  SOCIAL_LEAD_STATUS_TABS,
  type SocialLeadStatusBucket,
  type SocialMediaLeadRow,
  type SocialMediaLeadSource,
  writeDiscoveredSheetTabsToStorage,
  writeHrSheetSourcesToStorage,
} from "@/lib/google-sheets-social-leads"
import { ArrowLeftRight, Loader2, RefreshCw, Sheet } from "lucide-react"

type DealerOption = {
  id: string
  firstName: string
  lastName: string
  mobile: string
  email: string
}

type HrSocialMediaSheetsPanelProps = {
  dealers: DealerOption[]
  realtimeTick?: number
  onSyncComplete?: () => void
}

const SPREADSHEET_URL =
  "https://docs.google.com/spreadsheets/d/1XOBfLVkqJ6NHe8s1t-FAZXhwWUFwGfp3WwSYdHBriqk/edit"

/** Pull from Google Sheet + reload UI (fallback when backend 10-min cron/socket missed). */
const SHEET_AUTO_SYNC_MS = 10 * 60 * 1000

const isRealSheetSourceId = (id: string) => id && !id.startsWith("local-")

const hasLiveGoogleSheetSources = (list: SocialMediaLeadSource[]) =>
  list.some((source) => isRealSheetSourceId(source.id))

export function HrSocialMediaSheetsPanel({
  dealers,
  realtimeTick = 0,
  onSyncComplete,
}: HrSocialMediaSheetsPanelProps) {
  const { toast } = useToast()
  const [sources, setSources] = useState<SocialMediaLeadSource[]>([])
  const [activeSheetTab, setActiveSheetTab] = useState("")
  const [isLoadingSources, setIsLoadingSources] = useState(true)
  const [isDiscovering, setIsDiscovering] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [syncingId, setSyncingId] = useState<string | null>(null)
  const [leads, setLeads] = useState<SocialMediaLeadRow[]>([])
  const [leadStatusFilter, setLeadStatusFilter] = useState<SocialLeadStatusBucket | "all">("all")
  const [isLoadingLeads, setIsLoadingLeads] = useState(false)
  const [apiUnavailable, setApiUnavailable] = useState(false)
  const [googleCredentialsPending, setGoogleCredentialsPending] = useState(false)
  const [pendingDealerIds, setPendingDealerIds] = useState<Record<string, string[]>>({})
  const [isAutoSyncing, setIsAutoSyncing] = useState(false)
  const [lastAutoSyncAt, setLastAutoSyncAt] = useState<string | null>(null)

  const activeSource = useMemo(
    () => sources.find((s) => s.sheetTabName === activeSheetTab) ?? sources[0],
    [sources, activeSheetTab],
  )
  const activeSheetTabRef = useRef(activeSheetTab)
  activeSheetTabRef.current = activeSheetTab
  const lastAutoSyncAttemptRef = useRef(0)
  const syncingIdRef = useRef(syncingId)
  syncingIdRef.current = syncingId
  const apiUnavailableRef = useRef(apiUnavailable)
  apiUnavailableRef.current = apiUnavailable
  const googleCredentialsPendingRef = useRef(googleCredentialsPending)
  googleCredentialsPendingRef.current = googleCredentialsPending

  /** Keep spreadsheet tab order from Discover / defaults. */
  const orderedSources = useMemo(() => {
    const preferred = DEFAULT_SOCIAL_SHEET_TAB_NAMES.map((name) =>
      name.toLowerCase().replace(/[\s_-]+/g, ""),
    )
    const score = (source: SocialMediaLeadSource) => {
      const key = source.sheetTabName.toLowerCase().replace(/[\s_-]+/g, "")
      const idx = preferred.indexOf(key)
      if (idx >= 0) return idx
      if (source.enabled) return 100
      return 200
    }
    return [...sources].sort((a, b) => {
      const diff = score(a) - score(b)
      if (diff !== 0) return diff
      return a.displayName.localeCompare(b.displayName)
    })
  }, [sources])

  const leadStatusCounts = useMemo(() => {
    const counts: Record<SocialLeadStatusBucket | "all", number> = {
      all: leads.length,
      new: 0,
      pending: 0,
      not_interested: 0,
      interested: 0,
    }
    for (const row of leads) {
      counts[getSocialLeadStatusDisplay(row).bucket] += 1
    }
    return counts
  }, [leads])

  const filteredLeads = useMemo(() => {
    if (leadStatusFilter === "all") return leads
    return leads.filter((row) => getSocialLeadStatusDisplay(row).bucket === leadStatusFilter)
  }, [leads, leadStatusFilter])

  const loadSources = useCallback(async (): Promise<SocialMediaLeadSource[]> => {
    setIsLoadingSources(true)
    try {
      const response = await api.hr.sheetSources.getAll()
      const normalized = filterSourcesToDiscoveredTabs(normalizeSheetSourcesResponse(response))
      if (normalized.length > 0) {
        setSources(normalized)
        writeHrSheetSourcesToStorage(normalized)
        setApiUnavailable(false)
        if (hasLiveGoogleSheetSources(normalized)) {
          setGoogleCredentialsPending(false)
        }
        setActiveSheetTab((prev) => {
          if (prev && normalized.some((s) => s.sheetTabName === prev)) return prev
          return normalized[0].sheetTabName
        })
        return normalized
      }
      throw new Error("Empty sheet sources response")
    } catch (error) {
      const missing =
        error instanceof ApiError &&
        (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
      const stored = filterSourcesToDiscoveredTabs(readHrSheetSourcesFromStorage())
      const fallback =
        stored.length > 0
          ? stored
          : defaultSheetSourcesForSpreadsheet(DEFAULT_SOCIAL_LEADS_SPREADSHEET_ID)
      setSources(fallback)
      setApiUnavailable(missing)
      setActiveSheetTab((prev) => {
        if (prev && fallback.some((s) => s.sheetTabName === prev)) return prev
        return fallback[0]?.sheetTabName || ""
      })
      return fallback
    } finally {
      setIsLoadingSources(false)
    }
  }, [])

  const loadLeadsFromUploadBatch = useCallback(async (uploadId: string, sourceTab: string) => {
    const response = await api.hr.uploadedLeads.getById(uploadId, { limit: 200 })
    const rows = extractUploadRowsFromBatchResponse(response)
    return rows.map((row) => mapHrUploadRowToSocialLead(row, sourceTab))
  }, [])

  const resolveUploadIdForSource = useCallback(async (source: SocialMediaLeadSource) => {
    if (source.uploadId) return source.uploadId

    const uploadsResponse = await api.hr.uploadedLeads.getAll({ limit: 200 })
    const batches = extractUploadBatchesList(uploadsResponse)
    const match = matchSocialSheetUploadBatch(batches, source.sheetTabName)
    const id = match?.id || match?.batchId || match?.uploadId
    return id ? String(id) : ""
  }, [])

  const loadLeads = useCallback(
    async (source: SocialMediaLeadSource | undefined) => {
      if (!source?.sheetTabName) {
        setLeads([])
        return
      }

      setIsLoadingLeads(true)
      try {
        let loaded: SocialMediaLeadRow[] = []

        if (isRealSheetSourceId(source.id)) {
          try {
            const response = await api.hr.sheetSources.getLeads(source.id, { limit: 200 })
            loaded = normalizeSocialLeadsResponse(response)
          } catch {
            // Fall through to upload batch
          }
        }

        if (loaded.length === 0) {
          const uploadId = await resolveUploadIdForSource(source)
          if (uploadId) {
            loaded = await loadLeadsFromUploadBatch(uploadId, source.sheetTabName)
          }
        }

        setLeads(loaded)
      } catch {
        setLeads([])
      } finally {
        setIsLoadingLeads(false)
      }
    },
    [loadLeadsFromUploadBatch, resolveUploadIdForSource],
  )

  const refreshSourcesAndLeads = useCallback(async () => {
    const list = await loadSources()
    const tab = activeSheetTabRef.current
    const next = list.find((s) => s.sheetTabName === tab) ?? list[0]
    if (next) await loadLeads(next)
    return list
  }, [loadSources, loadLeads])

  /** Same as Sync now, but for timer / socket follow-up — pulls Google Sheet → DB → reload list. */
  const runAutoSyncAll = useCallback(
    async (options?: { silent?: boolean; reason?: string }) => {
      if (typeof window === "undefined") return false
      if (apiUnavailableRef.current || googleCredentialsPendingRef.current) return false
      if (syncingIdRef.current) return false

      const now = Date.now()
      if (now - lastAutoSyncAttemptRef.current < 60_000) return false
      lastAutoSyncAttemptRef.current = now

      setIsAutoSyncing(true)
      try {
        await api.hr.sheetSources.syncAll(DEFAULT_SOCIAL_LEADS_SPREADSHEET_ID, {
          suppressErrorLog: options?.silent === true,
        })
        await refreshSourcesAndLeads()
        const syncedAt = new Date().toISOString()
        setLastAutoSyncAt(syncedAt)
        onSyncComplete?.()
        if (!options?.silent) {
          toast({
            title: "Sheet data updated",
            description: "Latest leads loaded from Google Sheet.",
          })
        }
        return true
      } catch (error) {
        if (!options?.silent) {
          toast({
            title: "Auto-sync failed",
            description: error instanceof ApiError ? error.message : "Could not pull from Google Sheet.",
            variant: "destructive",
          })
        }
        await refreshSourcesAndLeads().catch(() => undefined)
        return false
      } finally {
        setIsAutoSyncing(false)
      }
    },
    [onSyncComplete, refreshSourcesAndLeads, toast],
  )

  useEffect(() => {
    void loadSources()
  }, [loadSources, realtimeTick])

  // Live refresh: backend cron / manual sync emits calling:uploads-updated (also driven by parent realtimeTick).
  useEffect(() => {
    if (typeof window === "undefined") return
    const token = localStorage.getItem("authToken")
    const socket = (token ? initRealtime(token) : null) || getRealtime()
    if (!socket) return

    const refreshFromSocket = () => {
      void refreshSourcesAndLeads()
    }

    const onUploadsUpdated = () => {
      refreshFromSocket()
    }

    const onBackendMutation = (evt?: { domain?: string; path?: string; reason?: string }) => {
      const domain = String(evt?.domain || "").toLowerCase()
      const path = String(evt?.path || "").toLowerCase()
      const reason = String(evt?.reason || "").toLowerCase()
      if (
        domain === "hr" ||
        path.includes("sheet") ||
        path.includes("leads") ||
        path.includes("calling") ||
        reason.includes("sheet")
      ) {
        refreshFromSocket()
      }
    }

    socket.on("calling:uploads-updated", onUploadsUpdated)
    socket.on("calling:actions-updated", refreshFromSocket)
    socket.on("backend:mutation", onBackendMutation)

    const onVisible = () => {
      if (document.visibilityState !== "visible") return
      const elapsed = Date.now() - lastAutoSyncAttemptRef.current
      if (elapsed >= SHEET_AUTO_SYNC_MS) {
        void runAutoSyncAll({ silent: true, reason: "visibility" })
      } else {
        refreshFromSocket()
      }
    }
    document.addEventListener("visibilitychange", onVisible)

    return () => {
      socket.off("calling:uploads-updated", onUploadsUpdated)
      socket.off("calling:actions-updated", refreshFromSocket)
      socket.off("backend:mutation", onBackendMutation)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [refreshSourcesAndLeads, runAutoSyncAll])

  // Auto-sync every 10 min while HR page is open — same as clicking Sync now on all enabled tabs.
  useEffect(() => {
    if (typeof window === "undefined") return
    const timer = window.setInterval(() => {
      void runAutoSyncAll({ silent: true, reason: "interval" })
    }, SHEET_AUTO_SYNC_MS)
    return () => window.clearInterval(timer)
  }, [runAutoSyncAll])

  useEffect(() => {
    setLeadStatusFilter("all")
  }, [activeSheetTab])

  useEffect(() => {
    if (activeSource) void loadLeads(activeSource)
  }, [activeSource, loadLeads, realtimeTick])

  useEffect(() => {
    if (!activeSource) return
    setPendingDealerIds((prev) => {
      if (prev[activeSource.id]) return prev
      return { ...prev, [activeSource.id]: [...activeSource.dealerIds] }
    })
  }, [activeSource])

  const handleDiscover = async () => {
    setIsDiscovering(true)
    try {
      const response = await api.hr.sheetSources.discover(DEFAULT_SOCIAL_LEADS_SPREADSHEET_ID)
      const tabs = normalizeDiscoverTabsResponse(response)
      const discovered = tabs.length > 0 ? tabs : DEFAULT_SOCIAL_SHEET_TAB_NAMES
      const reconciled = reconcileSheetSourcesWithDiscoveredTabs(
        sources,
        discovered,
        DEFAULT_SOCIAL_LEADS_SPREADSHEET_ID,
      )
      writeDiscoveredSheetTabsToStorage(discovered)
      setSources(reconciled)
      writeHrSheetSourcesToStorage(reconciled)
      setGoogleCredentialsPending(false)
      setApiUnavailable(false)
      setActiveSheetTab((prev) => {
        if (prev && reconciled.some((s) => s.sheetTabName === prev)) return prev
        return reconciled[0]?.sheetTabName || ""
      })
      toast({
        title: "Sheets discovered",
        description:
          tabs.length > 0
            ? `${tabs.length} tab(s) from spreadsheet — UI updated to match.`
            : "No tabs returned; showing default list.",
      })
    } catch (error) {
      const credentialsPending =
        isGoogleSheetsCredentialsPendingError(error) && !hasLiveGoogleSheetSources(sources)
      if (!hasLiveGoogleSheetSources(sources)) {
        const discovered = DEFAULT_SOCIAL_SHEET_TAB_NAMES
        const reconciled = reconcileSheetSourcesWithDiscoveredTabs(
          sources.length > 0 ? sources : defaultSheetSourcesForSpreadsheet(DEFAULT_SOCIAL_LEADS_SPREADSHEET_ID),
          discovered,
          DEFAULT_SOCIAL_LEADS_SPREADSHEET_ID,
        )
        writeDiscoveredSheetTabsToStorage(discovered)
        setSources(reconciled)
        writeHrSheetSourcesToStorage(reconciled)
        setActiveSheetTab((prev) => {
          if (prev && reconciled.some((s) => s.sheetTabName === prev)) return prev
          return reconciled[0]?.sheetTabName || ""
        })
      }

      if (credentialsPending) {
        setGoogleCredentialsPending(true)
        toast({
          title: "Google credentials pending",
          description:
            "Backend Google Sheets env is not set yet. Showing the 4 default sheet tabs. Add GOOGLE_SERVICE_ACCOUNT_JSON to server .env, then Discover again.",
        })
      } else {
        toast({
          title: "Discover failed",
          description:
            error instanceof ApiError
              ? error.message
              : "Could not reach Google Sheets. Existing tabs were kept.",
          variant: "destructive",
        })
      }
    } finally {
      setIsDiscovering(false)
    }
  }

  const saveSourceConfig = async (source: SocialMediaLeadSource, patch: Partial<SocialMediaLeadSource>) => {
    const next = { ...source, ...patch }
    setSources((prev) => {
      const updated = prev.map((s) => (s.id === source.id ? next : s))
      writeHrSheetSourcesToStorage(updated)
      return updated
    })

    if (!isRealSheetSourceId(source.id) || apiUnavailable) return next

    setIsSaving(true)
    try {
      const response = await api.hr.sheetSources.update(source.id, {
        enabled: next.enabled,
        dealerIds: next.dealerIds,
        activeLimitPerDealer: next.activeLimitPerDealer,
        displayName: next.displayName,
      })
      const updated = normalizeSheetSourcesResponse(response)
      if (updated.length === 1) {
        setSources((prev) => {
          const merged = prev.map((s) => (s.id === source.id ? { ...s, ...updated[0] } : s))
          writeHrSheetSourcesToStorage(merged)
          return merged
        })
        return { ...next, ...updated[0] }
      }
      return next
    } catch (error) {
      toast({
        title: "Save failed",
        description: error instanceof ApiError ? error.message : "Could not save sheet source config.",
        variant: "destructive",
      })
      return next
    } finally {
      setIsSaving(false)
    }
  }

  const runAssignUnassignedForSource = async (source: SocialMediaLeadSource) => {
    const uploadId = source.uploadId || (await resolveUploadIdForSource(source))
    if (!uploadId) return false

    try {
      await api.hr.assignUnassignedLeads(uploadId, {
        assignmentMode: "active_cap",
        activeLimitPerDealer: source.activeLimitPerDealer || 1,
        rebalance: true,
      })
      return true
    } catch {
      return false
    }
  }

  const toggleEnabled = async (source: SocialMediaLeadSource, enabled: boolean) => {
    await saveSourceConfig(source, { enabled })
  }

  const toggleDealer = (sourceId: string, dealerId: string) => {
    setPendingDealerIds((prev) => {
      const current = prev[sourceId] || []
      const next = current.includes(dealerId)
        ? current.filter((id) => id !== dealerId)
        : [...current, dealerId]
      return { ...prev, [sourceId]: next }
    })
  }

  const applyDealerPool = async (source: SocialMediaLeadSource) => {
    const dealerIds = pendingDealerIds[source.id] || []
    if (source.enabled && dealerIds.length === 0) {
      toast({
        title: "Select dealers",
        description: "Turn on a sheet tab and pick at least one dealer for round-robin assignment.",
        variant: "destructive",
      })
      return
    }
    const saved = await saveSourceConfig(source, { dealerIds })
    const assigned = await runAssignUnassignedForSource(saved)
    await loadLeads(saved)
    onSyncComplete?.()

    if (assigned) {
      toast({
        title: "Dealer pool saved & assigned",
        description: `${dealerIds.length} dealer(s) in pool. Unassigned leads distributed (1 active per dealer).`,
      })
    } else {
      toast({
        title: "Dealer pool saved",
        description: `${dealerIds.length} dealer(s) in pool. Run Sync now if leads are not visible yet.`,
      })
    }
  }

  const syncSource = async (source: SocialMediaLeadSource) => {
    if (!isRealSheetSourceId(source.id)) {
      toast({
        title: "Discover tabs first",
        description:
          "Click Discover tabs so this sheet gets a server id, or wait until backend Google credentials are configured.",
      })
      return
    }
    if (apiUnavailable) {
      toast({
        title: "Sync not available yet",
        description: "Backend sheet sync route is not ready.",
      })
      return
    }

    const dealerIds = pendingDealerIds[source.id] || source.dealerIds
    if (source.enabled && dealerIds.length === 0) {
      toast({
        title: "Select dealers first",
        description: "Check dealers in the pool and click Save dealer pool before syncing.",
        variant: "destructive",
      })
      return
    }

    setSyncingId(source.id)
    try {
      await api.hr.sheetSources.sync(source.id)
      setGoogleCredentialsPending(false)
      toast({
        title: "Sync complete",
        description: `${source.displayName} — leads imported. Assigning to dealer pool…`,
      })
      await loadSources()
      const refreshed =
        (await api.hr.sheetSources.getAll().then((r) => normalizeSheetSourcesResponse(r).find((s) => s.id === source.id))) ??
        source
      await runAssignUnassignedForSource(refreshed)
      await loadLeads(refreshed)
      onSyncComplete?.()
    } catch (error) {
      const credentialsPending =
        isGoogleSheetsCredentialsPendingError(error) && !hasLiveGoogleSheetSources(sources)
      if (credentialsPending) {
        setGoogleCredentialsPending(true)
        toast({
          title: "Google credentials pending",
          description: "Add GOOGLE_SERVICE_ACCOUNT_JSON to backend .env, then retry Sync now.",
        })
      } else {
        toast({
          title: "Sync failed",
          description: error instanceof ApiError ? error.message : "Could not sync sheet.",
          variant: "destructive",
        })
      }
    } finally {
      setSyncingId(null)
    }
  }

  if (isLoadingSources) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading social media sheet sources…
      </div>
    )
  }

  if (sources.length === 0) {
    return (
      <Card className="gap-0 overflow-hidden rounded-xl border-sky-200/80 bg-white py-0 shadow-sm">
        <div className="h-1 w-full bg-gradient-to-r from-sky-400 to-violet-400" />
        <CardContent className="space-y-2 py-6 text-center">
          <p className="text-sm text-muted-foreground">No sheet tabs configured.</p>
          <Button size="sm" onClick={() => void handleDiscover()} disabled={isDiscovering} className="h-8 gap-1.5 text-xs">
            {isDiscovering ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Discover spreadsheet tabs
          </Button>
        </CardContent>
      </Card>
    )
  }

  const currentTab = activeSource?.sheetTabName || sources[0].sheetTabName

  return (
    <div className="space-y-2">
      <Card className="gap-0 overflow-hidden rounded-xl border-sky-200/80 bg-white py-0 shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-sky-400 via-cyan-400 to-violet-400" />
        <CardHeader className="space-y-2 border-b border-sky-100/80 p-3 sm:px-4 sm:py-2.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-cyan-600 text-white shadow-sm">
                <Sheet className="size-3.5" />
              </span>
              <div className="min-w-0">
                <CardTitle className="text-sm text-sky-950 sm:text-base">Social Media Leads</CardTitle>
                <CardDescription className="text-[11px] leading-snug">
                  Google Sheet tabs · auto-sync every 10 min + socket · Sync now for immediate pull
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 border-sky-200 px-2 text-[11px] text-sky-900"
                onClick={() => void handleDiscover()}
                disabled={isDiscovering}
              >
                {isDiscovering ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                Discover
              </Button>
              <a
                href={SPREADSHEET_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-medium text-sky-700 hover:underline"
              >
                Open sheet
              </a>
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            <Badge variant="outline" className="h-5 border-sky-200 bg-sky-50 px-1.5 text-[10px] font-medium text-sky-900">
              {isAutoSyncing
                ? "Auto-syncing…"
                : lastAutoSyncAt
                  ? `Auto-sync ${new Date(lastAutoSyncAt).toLocaleTimeString()}`
                  : "Auto-sync 10 min + socket"}
            </Badge>
            {googleCredentialsPending ? (
              <Badge variant="outline" className="h-5 border-amber-200 bg-amber-50 px-1.5 text-[10px] text-amber-900">
                Google credentials pending
              </Badge>
            ) : apiUnavailable ? (
              <Badge variant="outline" className="h-5 border-amber-200 bg-amber-50 px-1.5 text-[10px] text-amber-900">
                API pending — saved locally
              </Badge>
            ) : null}
          </div>
        </CardHeader>
      </Card>

      <Tabs value={currentTab} onValueChange={setActiveSheetTab} className="space-y-2">
        <TabsList className="flex h-auto w-full justify-start gap-0.5 overflow-x-auto whitespace-nowrap rounded-xl border border-sky-100 bg-sky-50/40 p-1">
          {orderedSources.map((source) => (
            <TabsTrigger
              key={source.id}
              value={source.sheetTabName}
              className="h-7 shrink-0 gap-1 rounded-lg px-2 text-[11px] font-semibold text-sky-800/80 data-[state=active]:!bg-sky-100 data-[state=active]:!text-sky-900"
            >
              {source.displayName}
              {source.enabled ? (
                <span className="inline-block size-1.5 rounded-full bg-emerald-500" />
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>

        {orderedSources.map((source) => {
          const dealerIds = pendingDealerIds[source.id] || source.dealerIds
          const isSyncing = syncingId === source.id

          return (
            <TabsContent key={source.id} value={source.sheetTabName} className="mt-0 space-y-2">
              <Card className="gap-0 overflow-hidden rounded-xl border-violet-200/80 bg-white py-0 shadow-sm">
                <div className="h-1 w-full bg-gradient-to-r from-violet-400 to-sky-400" />
                <CardHeader className="space-y-0 border-b border-violet-100/80 p-3 sm:px-4 sm:py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-sm text-violet-950">{source.displayName}</CardTitle>
                      <CardDescription className="text-[10px]">
                        Tab <code className="text-foreground">{source.sheetTabName}</code>
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] font-medium text-violet-900">
                        <Switch
                          checked={source.enabled}
                          onCheckedChange={(checked) => void toggleEnabled(source, checked)}
                        />
                        Enabled
                      </label>
                      <Button
                        size="sm"
                        className="h-7 gap-1 bg-gradient-to-r from-violet-600 to-sky-600 px-2.5 text-[11px] text-white"
                        disabled={!source.enabled || isSyncing}
                        onClick={() => void syncSource(source)}
                      >
                        {isSyncing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                        Sync now
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 p-3 sm:px-4 sm:pb-3">
                  <div className="flex flex-wrap items-center gap-1 text-[10px]">
                    {source.rowCount != null ? (
                      <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                        {source.rowCount} rows
                      </Badge>
                    ) : null}
                    {source.assignedCount != null ? (
                      <Badge variant="outline" className="h-5 border-sky-200 bg-sky-50 px-1.5 text-[10px] text-sky-900">
                        Assigned {source.assignedCount}
                      </Badge>
                    ) : null}
                    {source.unassignedCount != null ? (
                      <Badge variant="outline" className="h-5 border-amber-200 bg-amber-50 px-1.5 text-[10px] text-amber-900">
                        Unassigned {source.unassignedCount}
                      </Badge>
                    ) : null}
                    {source.completedCount != null ? (
                      <Badge variant="outline" className="h-5 border-emerald-200 bg-emerald-50 px-1.5 text-[10px] text-emerald-900">
                        Completed {source.completedCount}
                      </Badge>
                    ) : null}
                    {source.lastSyncedAt ? (
                      <span className="text-muted-foreground">
                        Last {new Date(source.lastSyncedAt).toLocaleString()}
                      </span>
                    ) : null}
                    {source.lastSyncStatus === "error" && source.lastSyncError ? (
                      <span className="text-rose-600">{source.lastSyncError}</span>
                    ) : null}
                  </div>

                  {source.enabled ? (
                    <div className="space-y-2 rounded-lg border border-violet-100 bg-violet-50/30 p-2.5">
                      <p className="text-[11px] font-semibold text-violet-950">
                        Dealer pool · round-robin · 1 active lead each
                      </p>
                      {dealers.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No dealers with Quotation access.</p>
                      ) : (
                        <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2 xl:grid-cols-3">
                          {dealers.map((dealer) => (
                            <label
                              key={dealer.id}
                              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 transition-colors ${
                                dealerIds.includes(dealer.id)
                                  ? "border-violet-300 bg-white shadow-sm ring-1 ring-violet-200/60"
                                  : "border-violet-100 bg-white hover:border-violet-200 hover:bg-violet-50/50"
                              }`}
                            >
                              <Checkbox
                                checked={dealerIds.includes(dealer.id)}
                                onCheckedChange={() => toggleDealer(source.id, dealer.id)}
                              />
                              <div className="min-w-0">
                                <p className="truncate text-[12px] font-semibold leading-tight text-violet-950">
                                  {dealer.firstName} {dealer.lastName}
                                </p>
                                <p className="truncate text-[10px] text-muted-foreground">
                                  {dealer.mobile}
                                  {dealer.email ? ` · ${dealer.email}` : ""}
                                </p>
                              </div>
                            </label>
                          ))}
                        </div>
                      )}
                      <div className="flex justify-end border-t border-violet-100 pt-2">
                        <Button
                          size="sm"
                          className="h-7 px-2.5 text-[11px]"
                          disabled={isSaving}
                          onClick={() => void applyDealerPool(source)}
                        >
                          {isSaving ? "Saving…" : "Save dealer pool"}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Turn on <span className="font-medium text-foreground">Enabled</span> to configure dealers and sync.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card className="gap-0 overflow-hidden rounded-xl border-emerald-200/80 bg-white py-0 shadow-sm">
                <div className="h-1 w-full bg-gradient-to-r from-emerald-400 to-teal-400" />
                <CardHeader className="space-y-0 border-b border-emerald-100/80 p-3 sm:px-4 sm:py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-sm text-emerald-950">Leads from sheet</CardTitle>
                      <CardDescription className="text-[10px] leading-snug">
                        New · Pending · Not interested · Interested / Visit
                      </CardDescription>
                    </div>
                    {isAutoSyncing || isLoadingLeads ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                        <Loader2 className="size-3 animate-spin" />
                        {isAutoSyncing ? "Syncing…" : "Loading…"}
                      </span>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 p-3 sm:px-4 sm:pb-3">
                  <div className="flex flex-wrap gap-1">
                    {SOCIAL_LEAD_STATUS_TABS.map((tab) => {
                      const active = leadStatusFilter === tab.key
                      const count = leadStatusCounts[tab.key]
                      return (
                        <Button
                          key={tab.key}
                          type="button"
                          size="sm"
                          variant="outline"
                          className={`h-7 px-2 text-[11px] ${active ? tab.activeClass : ""}`}
                          onClick={() => setLeadStatusFilter(tab.key)}
                        >
                          {tab.label}
                          <span className="ml-1 tabular-nums opacity-80">({count})</span>
                        </Button>
                      )
                    })}
                  </div>
                  {isLoadingLeads ? (
                    <div className="py-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading leads…
                    </div>
                  ) : leads.length === 0 ? (
                    <div className="text-sm text-muted-foreground py-6 text-center space-y-2">
                      <p>
                        {googleCredentialsPending
                          ? "Leads appear after backend Google credentials are set and Sync now runs."
                          : "No leads in this tab yet."}
                      </p>
                      <p className="text-xs">
                        Steps: (1) check dealers → <span className="font-medium text-foreground">Save dealer pool</span>
                        → (2) <span className="font-medium text-foreground">Sync now</span> to pull from Google Sheet.
                        Synced leads also show under <span className="font-medium text-foreground">Uploaded Data</span>.
                      </p>
                    </div>
                  ) : filteredLeads.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-6 text-center">
                      No leads in this status. Try another filter tab.
                    </p>
                  ) : (
                    <div className="max-h-[420px] space-y-1.5 overflow-auto pr-0.5">
                      {filteredLeads.map((row, idx) => {
                        const display = getSocialLeadStatusDisplay(row)
                        const transferred = rowHasTransferFromNotConnected(row)
                        const latestTagged = extractLatestTaggedCallStatus(row)
                        const sheetFinalStale =
                          Boolean(row.finalDecision) &&
                          Boolean(latestTagged) &&
                          display.label !== "Not interested" &&
                          /not interest/i.test(String(row.finalDecision || ""))
                        const email = row.email || extractSocialLeadEmail(row.raw)
                        const formAnswers =
                          row.formAnswers && row.formAnswers.length > 0
                            ? row.formAnswers
                            : extractSocialFormAnswers(row.raw)
                        return (
                          <div
                            key={row.id || `${row.mobile}-${idx}`}
                            className={`space-y-0.5 rounded-lg border border-l-[3px] border-border/50 p-2 ${display.cardAccentClassName}`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <p className="truncate text-[13px] font-semibold leading-tight">{row.name || "—"}</p>
                                <p className="text-[10px] text-muted-foreground">
                                  {row.mobile}
                                  {row.platform ? ` · ${row.platform}` : ""}
                                  {row.campaignName ? ` · ${row.campaignName}` : ""}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                {transferred ? (
                                  <Badge
                                    variant="outline"
                                    className="h-5 gap-0.5 border-amber-200 bg-amber-50 px-1.5 text-[10px] text-amber-900"
                                  >
                                    <ArrowLeftRight className="size-2.5" />
                                    From Not Connected
                                  </Badge>
                                ) : null}
                                <Badge variant="outline" className={display.badgeClassName}>
                                  {display.label}
                                </Badge>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[11px] sm:grid-cols-2">
                              {row.address ? (
                                <p className="line-clamp-1">
                                  <span className="text-muted-foreground">Address:</span> {row.address}
                                </p>
                              ) : null}
                              {email ? (
                                <p className="truncate">
                                  <span className="text-muted-foreground">Email:</span> {email}
                                </p>
                              ) : null}
                              {row.kw ? (
                                <p>
                                  <span className="text-muted-foreground">KW:</span> {row.kw}
                                </p>
                              ) : null}
                              {row.assignedPersonName ? (
                                <p className="truncate">
                                  <span className="text-muted-foreground">Sheet:</span> {row.assignedPersonName}
                                </p>
                              ) : null}
                              {row.assignedDealerName ? (
                                <p className="truncate">
                                  <span className="text-muted-foreground">Dealer:</span> {row.assignedDealerName}
                                </p>
                              ) : null}
                              {formAnswers.map((qa) => (
                                <p key={`${qa.question}-${qa.answer}`} className="sm:col-span-2">
                                  <span className="text-muted-foreground">{qa.question}:</span> {qa.answer}
                                </p>
                              ))}
                              {row.firstCallResponse ? (
                                <p>
                                  <span className="text-muted-foreground">1st:</span> {row.firstCallResponse}
                                </p>
                              ) : null}
                              {row.secondCallResponse ? (
                                <p>
                                  <span className="text-muted-foreground">2nd:</span> {row.secondCallResponse}
                                </p>
                              ) : null}
                              {row.remarks ? (
                                <p className="line-clamp-1 sm:col-span-2">
                                  <span className="text-muted-foreground">Remarks:</span> {row.remarks}
                                </p>
                              ) : null}
                              {row.finalDecision ? (
                                <p className="sm:col-span-2">
                                  <span className="text-muted-foreground">Final:</span>{" "}
                                  {sheetFinalStale ? (
                                    <span>
                                      <span className="text-muted-foreground line-through">{row.finalDecision}</span>
                                      {" → "}
                                      <span className="font-medium text-emerald-800">{display.label}</span>
                                    </span>
                                  ) : (
                                    row.finalDecision
                                  )}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          )
        })}
      </Tabs>
    </div>
  )
}
