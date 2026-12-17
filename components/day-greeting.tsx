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
        className,
      )}
    >
      <div className={DEALER_STRIP_TONES.orange} />
      <div className="relative flex items-center gap-2.5 px-3 py-2 sm:px-4">
        <div
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-xl text-white shadow-md",
            DEALER_ICON_BADGE_TONES.orange,
          )}
        >
          <Icon className="size-4" />
        </div>
        <div className="min-w-0 flex-1 md:flex md:items-baseline md:gap-3">
          <h1 className="shrink-0 text-base font-semibold tracking-tight text-orange-950 sm:text-lg">{hello}</h1>
          <p className="truncate text-xs text-orange-900/70 sm:text-[13px]">{quoteFor(now, part)}</p>
        </div>
        <p className="hidden shrink-0 text-[11px] font-semibold uppercase tracking-wide text-orange-700/80 lg:block">
          {when}
        </p>
      </div>
    </div>
  )
}
