"use client"

import { useEffect, useState } from "react"
import { CloudSun, Moon, SunMedium } from "lucide-react"
import { DEALER_ICON_BADGE_TONES, DEALER_STRIP_TONES } from "@/lib/dealer-portal-ui"
import { cn } from "@/lib/utils"

type DayPart = "morning" | "afternoon" | "evening"

const QUOTES: Record<DayPart, string[]> = {
  morning: [
    "A clear morning makes a clear quotation.",
    "Start with the customer who is waiting on you.",
    "One careful call can open the whole day.",
    "Good files begin before the sun gets high.",
  ],
  afternoon: [
    "Keep the files moving while the day is still warm.",
    "Check the journey — someone is ready for the next step.",
    "One approved quotation is a good afternoon.",
    "The best follow-up is the one you send now.",
  ],
  evening: [
    "Close the day with the files you promised.",
    "Tomorrow’s approvals start with today’s notes.",
    "A tidy evening keeps the morning easy.",
    "Leave the next person a clear next step.",
  ],
}

function dayPart(date: Date): DayPart {
  const hour = date.getHours()
  if (hour < 12) return "morning"
  if (hour < 17) return "afternoon"
  return "evening"
}

function greetingLabel(part: DayPart): string {
  if (part === "morning") return "Good morning"
  if (part === "afternoon") return "Good afternoon"
  return "Good evening"
}

function quoteFor(date: Date, part: DayPart): string {
  const lines = QUOTES[part]
  const index = (date.getDate() + date.getHours()) % lines.length
  return lines[index]
}

export function DayGreeting({
  name,
  className,
}: {
  name?: string | null
  className?: string
}) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const part = dayPart(now)
  const who = String(name || "").trim()
  const hello = who ? `${greetingLabel(part)}, ${who}` : greetingLabel(part)
  const when = now.toLocaleString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  })
  const Icon = part === "morning" ? SunMedium : part === "afternoon" ? CloudSun : Moon

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-orange-200/80 bg-gradient-to-b from-white to-orange-50/45 shadow-sm",
        "dark:border-white/[0.08] dark:bg-[#141414] dark:bg-none dark:shadow-none",
        className,
      )}
    >
      <div className={cn(DEALER_STRIP_TONES.orange, "max-sm:h-0.5 dark:from-orange-500/80 dark:via-amber-500/50 dark:to-transparent")} />
      <div className="relative flex items-center gap-2 px-2.5 py-1.5 sm:gap-2.5 sm:px-3.5">
        <div
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-lg text-white shadow-md sm:size-8",
            DEALER_ICON_BADGE_TONES.orange,
            "dark:bg-orange-500/20 dark:text-orange-200 dark:shadow-none dark:ring-1 dark:ring-orange-400/30",
          )}
        >
          <Icon className="size-3.5" />
        </div>
        <div className="min-w-0 flex-1 md:flex md:items-baseline md:gap-3">
          <h1 className="truncate text-[13px] font-semibold tracking-tight text-orange-950 sm:text-sm dark:text-zinc-50">
            {hello}
          </h1>
          <p className="hidden truncate text-[11px] text-orange-900/70 sm:block sm:text-xs dark:text-zinc-400">
            {quoteFor(now, part)}
          </p>
        </div>
        <p className="hidden shrink-0 text-[10px] font-semibold uppercase tracking-[0.08em] text-orange-700/80 lg:block dark:text-zinc-500">
          {when}
        </p>
      </div>
    </div>
  )
}
