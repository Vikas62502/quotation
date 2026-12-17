"use client"

import type { RefObject } from "react"
import { Button } from "@/components/ui/button"

type IncrementalListSentinelProps = {
  sentinelRef: RefObject<HTMLDivElement | null>
  visibleCount: number
  totalCount: number
  hasMore: boolean
  onLoadMore: () => void
  className?: string
  /** When false, only the scroll sentinel remains (no Load more button). Default true. */
  showManualLoadMore?: boolean
}

export function IncrementalListSentinel({
  sentinelRef,
  visibleCount,
  totalCount,
  hasMore,
  onLoadMore,
  className,
  showManualLoadMore = true,
}: IncrementalListSentinelProps) {
  if (totalCount === 0) return null

  return (
    <div className={className ?? "pt-3 pb-1"}>
      <p className="text-center text-xs text-muted-foreground">
        Showing {visibleCount.toLocaleString()} of {totalCount.toLocaleString()}
        {hasMore ? " — scroll for more" : ""}
      </p>
      {hasMore ? (
        <>
          <div ref={sentinelRef} className="h-8 w-full" aria-hidden />
          {showManualLoadMore ? (
            <Button type="button" variant="outline" size="sm" className="mt-2 w-full" onClick={onLoadMore}>
              Load more
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
