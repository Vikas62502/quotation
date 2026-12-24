import {
  extractQuotationListFromApiResponse,
  extractQuotationListTotalFromApiResponse,
} from "./operational-install-queue"

function extractPaginationTotalPages(response: unknown): number | null {
  if (!response || typeof response !== "object") return null
  const root = response as Record<string, unknown>
  const nested =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null
  const pagination = (root.pagination ?? nested?.pagination) as Record<string, unknown> | undefined
  const totalPages = Number(pagination?.totalPages)
  return Number.isFinite(totalPages) && totalPages > 0 ? totalPages : null
}

export type FetchPaginatedListOptions = {
  pageSize?: number
  maxPages?: number
  /** Called after page 1 so UI can paint before remaining pages finish. */
  onFirstPage?: (payload: { rows: unknown[]; total: number | null }) => void
  /** Called after each extra page (2..N) for progressive merge. */
  onPage?: (payload: { page: number; rows: unknown[]; allRows: unknown[]; total: number | null }) => void
  /** Abort remaining pages when true (e.g. tab/request superseded). */
  shouldCancel?: () => boolean
}

/** Fetches every page from a paginated quotations list API (default page size 250). */
export async function fetchAllPaginatedQuotationListPages(
  fetchPage: (page: number, limit: number) => Promise<unknown>,
  options?: FetchPaginatedListOptions,
): Promise<{ rows: unknown[]; total: number | null }> {
  const pageSize = options?.pageSize ?? 250
  const maxPages = options?.maxPages ?? 50

  const firstResponse = await fetchPage(1, pageSize)
  const allRows = [...extractQuotationListFromApiResponse(firstResponse)]
  let total = extractQuotationListTotalFromApiResponse(firstResponse)
  const totalPages = extractPaginationTotalPages(firstResponse)

  options?.onFirstPage?.({ rows: [...allRows], total })

  if (options?.shouldCancel?.()) {
    const resolvedTotal = Math.max(total ?? 0, allRows.length) || (allRows.length > 0 ? allRows.length : null)
    return { rows: allRows, total: resolvedTotal }
  }

  const appendPage = (page: number, response: unknown) => {
    const rows = extractQuotationListFromApiResponse(response)
    allRows.push(...rows)
    options?.onPage?.({ page, rows, allRows: [...allRows], total })
    return rows
  }

  const fetchPagesInBatches = async (pages: number[]) => {
    const concurrency = 3
    for (let index = 0; index < pages.length; index += concurrency) {
      if (options?.shouldCancel?.()) break
      const batch = pages.slice(index, index + concurrency)
      const responses = await Promise.all(batch.map((page) => fetchPage(page, pageSize)))
      responses.forEach((response, offset) => {
        appendPage(batch[offset], response)
      })
    }
  }

  if (totalPages != null && totalPages > 1) {
    const pages = Array.from(
      { length: Math.min(totalPages, maxPages) - 1 },
      (_, index) => index + 2,
    )
    await fetchPagesInBatches(pages)
  } else if (allRows.length === pageSize && (total == null || total > allRows.length)) {
    let page = 2
    while (page <= maxPages) {
      if (options?.shouldCancel?.()) break
      const response = await fetchPage(page, pageSize)
      const rows = appendPage(page, response)
      if (rows.length === 0 || rows.length < pageSize) break
      page++
    }
  }

  const resolvedTotal = Math.max(total ?? 0, allRows.length) || (allRows.length > 0 ? allRows.length : null)
  return { rows: allRows, total: resolvedTotal }
}
