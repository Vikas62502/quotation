"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { MotivationalLoader } from "@/components/motivational-loader"
import { subscribeAppLoader } from "@/lib/app-loader"

function RouteLoadingOverlayInner() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const routeKey = `${pathname}?${searchParams?.toString() ?? ""}`
  const [routeVisible, setRouteVisible] = useState(false)
  const [manualVisible, setManualVisible] = useState(false)
  const [label, setLabel] = useState("Loading")
  const hideTimer = useRef<number | null>(null)
  const safetyTimer = useRef<number | null>(null)
  const shownAt = useRef(0)
  const prevRoute = useRef(routeKey)
  const pendingNav = useRef(false)

  const clearTimers = () => {
    if (hideTimer.current != null) window.clearTimeout(hideTimer.current)
    if (safetyTimer.current != null) window.clearTimeout(safetyTimer.current)
    hideTimer.current = null
    safetyTimer.current = null
  }

  useEffect(() => {
    if (prevRoute.current === routeKey) return
    prevRoute.current = routeKey
    if (!pendingNav.current && !routeVisible) return
    pendingNav.current = false
    const elapsed = Date.now() - shownAt.current
    const wait = Math.max(360 - elapsed, 60)
    if (hideTimer.current != null) window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => {
      setRouteVisible(false)
      if (safetyTimer.current != null) window.clearTimeout(safetyTimer.current)
      safetyTimer.current = null
    }, wait)
  }, [routeKey, routeVisible])

  useEffect(
    () =>
      subscribeAppLoader((visible, nextLabel) => {
        // Subscribe callbacks can fire from other effects — keep updates in a macrotask.
        window.setTimeout(() => {
          setManualVisible(visible)
          if (nextLabel) setLabel(nextLabel)
        }, 0)
      }),
    [],
  )

  useEffect(() => {
    const sameOriginNav = (href: string) => {
      try {
        const url = new URL(href, window.location.href)
        if (url.origin !== window.location.origin) return false
        const next = `${url.pathname}?${url.searchParams.toString()}`
        const current = `${window.location.pathname}?${new URLSearchParams(window.location.search).toString()}`
        return next !== current
      } catch {
        return false
      }
    }

    const beginRouteLoad = () => {
      pendingNav.current = true
      shownAt.current = Date.now()
      clearTimers()
      setRouteVisible(true)
      setLabel("Loading")
      safetyTimer.current = window.setTimeout(() => {
        setRouteVisible(false)
        pendingNav.current = false
      }, 10_000)
    }

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return
      if (event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (!target) return
      const anchor = target.closest("a[href]") as HTMLAnchorElement | null
      if (!anchor) return
      if (anchor.target && anchor.target !== "_self") return
      if (anchor.hasAttribute("download")) return
      const href = anchor.getAttribute("href")
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return
      if (sameOriginNav(href)) beginRouteLoad()
    }

    const onPopState = () => beginRouteLoad()

    document.addEventListener("click", onClick, true)
    window.addEventListener("popstate", onPopState)
    return () => {
      document.removeEventListener("click", onClick, true)
      window.removeEventListener("popstate", onPopState)
      clearTimers()
    }
  }, [])

  const visible = routeVisible || manualVisible
  if (!visible) return null

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#faf8f5]/94 backdrop-blur-[2px] dark:bg-[#0a0a0a]/94">
      <MotivationalLoader
        variant="full"
        label={label}
        className="min-h-0 w-full max-w-xl bg-transparent dark:bg-transparent"
      />
    </div>
  )
}

export function RouteLoadingOverlay() {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) return null

  return (
    <Suspense fallback={null}>
      <RouteLoadingOverlayInner />
    </Suspense>
  )
}
