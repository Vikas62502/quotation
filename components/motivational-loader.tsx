"use client"

import { useEffect, useState } from "react"
import { hideAppLoader, showAppLoader } from "@/lib/app-loader"
import { MOTIVATIONAL_QUOTES, pickMotivationalQuote } from "@/lib/motivational-quotes"
import { cn } from "@/lib/utils"

type MotivationalLoaderProps = {
  /** Full-viewport route loading vs compact panel fallback */
  variant?: "full" | "compact"
  /** Optional status line under the quote */
  label?: string
  className?: string
}

export function MotivationalLoader({
  variant = "full",
  label = "Loading",
  className,
}: MotivationalLoaderProps) {
  const [index, setIndex] = useState(0)
  const [visible, setVisible] = useState(true)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setIndex(Math.floor(Date.now() / 1000) % MOTIVATIONAL_QUOTES.length)
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    let fadeTimer: number | undefined
    const id = window.setInterval(() => {
      setVisible(false)
      fadeTimer = window.setTimeout(() => {
        setIndex((current) => (current + 1) % MOTIVATIONAL_QUOTES.length)
        setVisible(true)
      }, 280)
    }, 4200)
    return () => {
      window.clearInterval(id)
      if (fadeTimer) window.clearTimeout(fadeTimer)
    }
  }, [ready])

  const quote = MOTIVATIONAL_QUOTES[index] ?? pickMotivationalQuote(0)
  const isFull = variant === "full"

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn(
        "relative flex w-full flex-col items-center justify-center overflow-hidden",
        isFull
          ? "min-h-[100dvh] w-full bg-[#faf8f5] dark:bg-[#0a0a0a]"
          : "min-h-[14rem] w-full rounded-2xl border border-orange-200/60 bg-gradient-to-b from-white to-orange-50/40 px-4 py-10 dark:border-white/[0.08] dark:bg-[#121212] dark:bg-none",
        className,
      )}
    >
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0",
          isFull &&
            "bg-[radial-gradient(ellipse_70%_45%_at_50%_20%,rgba(231,111,0,0.12),transparent_60%)] dark:bg-[radial-gradient(ellipse_70%_45%_at_50%_18%,rgba(231,111,0,0.18),transparent_55%)]",
        )}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[28rem] -translate-x-1/2 rounded-full bg-orange-400/20 blur-3xl dark:bg-orange-500/15"
      />

      <div
        className={cn(
          "relative z-[1] flex w-full max-w-lg flex-col items-center px-6 text-center",
          !isFull && "max-w-md",
        )}
      >
        <div className="relative mb-7 flex size-16 items-center justify-center sm:mb-8 sm:size-[4.5rem]">
          <span
            aria-hidden
            className="absolute inset-0 rounded-full border border-orange-300/50 dark:border-orange-400/25"
          />
          <span
            aria-hidden
            className="motivational-loader-ring absolute inset-[-3px] rounded-full border-2 border-transparent border-t-orange-500 border-r-orange-400/40 dark:border-t-orange-400 dark:border-r-orange-500/30"
          />
          <span
            aria-hidden
            className="absolute inset-[6px] rounded-full bg-gradient-to-br from-orange-500 to-amber-600 shadow-lg shadow-orange-500/30 dark:shadow-orange-500/20"
          />
          <svg
            viewBox="0 0 24 24"
            className="relative z-[1] size-7 text-white sm:size-8"
            fill="currentColor"
            aria-hidden
          >
            <path d="M12 3.2a1 1 0 0 1 1 1V6a1 1 0 1 1-2 0V4.2a1 1 0 0 1 1-1Zm0 12.3a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7.8-4.5a1 1 0 0 1-1 1H17a1 1 0 1 1 0-2h1.8a1 1 0 0 1 1 1ZM7 12a1 1 0 0 1-1 1H4.2a1 1 0 1 1 0-2H6a1 1 0 0 1 1 1Zm9.95 5.36a1 1 0 0 1-1.41 0l-1.27-1.27a1 1 0 1 1 1.41-1.41l1.27 1.27a1 1 0 0 1 0 1.41ZM9.73 9.32a1 1 0 0 1-1.41 0L7.05 8.05A1 1 0 0 1 8.46 6.6l1.27 1.27a1 1 0 0 1 0 1.41Zm0 7.07a1 1 0 0 1 0-1.41l1.27-1.27a1 1 0 0 1 1.41 1.41l-1.27 1.27a1 1 0 0 1-1.41 0Zm7.07-7.07a1 1 0 0 1 0-1.41l1.27-1.27a1 1 0 1 1 1.41 1.41l-1.27 1.27a1 1 0 0 1-1.41 0Z" />
          </svg>
        </div>

        <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.28em] text-orange-700/80 dark:text-orange-300/80">
          Chairbord Solar
        </p>

        <blockquote
          className={cn(
            "min-h-[4.5rem] text-balance text-[1.05rem] font-medium leading-relaxed tracking-tight text-stone-800 transition-all duration-300 sm:min-h-[5rem] sm:text-xl sm:leading-snug dark:text-zinc-100",
            visible ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
          )}
        >
          <span className="mr-1 text-orange-400/80 dark:text-orange-400/70" aria-hidden>
            “
          </span>
          {quote}
          <span className="ml-0.5 text-orange-400/80 dark:text-orange-400/70" aria-hidden>
            ”
          </span>
        </blockquote>

        <div className="mt-6 flex flex-col items-center gap-3">
          <div className="h-[2px] w-28 overflow-hidden rounded-full bg-orange-200/80 dark:bg-white/10">
            <div className="motivational-loader-shimmer h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-orange-500 to-transparent dark:via-orange-400" />
          </div>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500 dark:text-zinc-500">
            {label}
            <span className="inline-block w-6 text-left" aria-hidden>
              …
            </span>
          </p>
        </div>
      </div>
    </div>
  )
}

/**
 * Panel / dynamic() fallback — drives the global premium overlay so the
 * quote loader appears consistently (route + chunk loads).
 */
export function MotivationalLoaderFallback({ label }: { label?: string }) {
  useEffect(() => {
    showAppLoader(label ?? "Loading")
    return () => hideAppLoader()
  }, [label])

  return <div className="min-h-[12rem] w-full" aria-busy="true" aria-label={label ?? "Loading"} />
}
