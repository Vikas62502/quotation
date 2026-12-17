"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Quote, SunMedium } from "lucide-react"
import { cn } from "@/lib/utils"

const DAY_QUOTES = [
  "A clear quote today saves a follow-up tomorrow.",
  "Every approved file started as one honest conversation.",
  "Call the lead while the interest is still warm.",
  "Small daily progress fills the installation calendar.",
  "The best quotation is the one the customer understands.",
  "Morning calls open the files that close this month.",
  "Write the next step before you leave the screen.",
  "A tidy journey makes the customer feel looked after.",
  "Sunlight is free. A clear proposal is how we earn trust.",
  "One completed metering file is worth ten pending ones.",
  "Ask the next question. The file moves when you do.",
  "Good records today are a calm confirmation tomorrow.",
] as const

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

type DayPart = "morning" | "afternoon" | "evening" | "night"

function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return "morning"
  if (hour >= 12 && hour < 17) return "afternoon"
  if (hour >= 17 && hour < 21) return "evening"
  return "night"
}

function greetingFor(part: DayPart): string {
  if (part === "morning") return "Good morning"
  if (part === "afternoon") return "Good afternoon"
  if (part === "evening") return "Good evening"
  return "Good night"
}

const PART_THEME: Record<DayPart, { wrap: string; chip: string; quote: string; today: string }> = {
  morning: {
    wrap: "border-amber-200/80 bg-gradient-to-br from-amber-50 via-orange-50 to-white",
    chip: "bg-amber-100 text-amber-800",
    quote: "border-amber-100 bg-white/80 text-amber-950",
    today: "bg-orange-500 text-white",
  },
  afternoon: {
    wrap: "border-orange-200/80 bg-gradient-to-br from-orange-50 via-amber-50 to-sky-50",
    chip: "bg-orange-100 text-orange-800",
    quote: "border-orange-100 bg-white/80 text-orange-950",
    today: "bg-orange-500 text-white",
  },
  evening: {
    wrap: "border-rose-200/80 bg-gradient-to-br from-orange-50 via-rose-50 to-white",
    chip: "bg-rose-100 text-rose-800",
    quote: "border-rose-100 bg-white/80 text-rose-950",
    today: "bg-rose-500 text-white",
  },
  night: {
    wrap: "border-slate-200/80 bg-gradient-to-br from-slate-50 via-orange-50/70 to-white",
    chip: "bg-slate-100 text-slate-700",
    quote: "border-slate-100 bg-white/80 text-slate-800",
    today: "bg-slate-700 text-white",
  },
}

function monthCells(year: number, month: number): Array<number | null> {
  const firstWeekday = new Date(year, month, 1).getDay()
  const count = new Date(year, month + 1, 0).getDate()
  const cells: Array<number | null> = Array.from({ length: firstWeekday }, () => null)
  for (let day = 1; day <= count; day += 1) cells.push(day)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export function DashboardWelcomeBanner({
  name,
  note,
  action,
  className,
}: {
  name?: string | null
  note?: string | null
  action?: ReactNode
  className?: string
}) {
  const [now, setNow] = useState<Date | null>(null)
  const [quoteIndex, setQuoteIndex] = useState(0)

  useEffect(() => {
    const tick = () => setNow(new Date())
    tick()
    const clock = window.setInterval(tick, 30_000)
    const day = new Date().getDate()
    setQuoteIndex(day % DAY_QUOTES.length)
    const quotes = window.setInterval(() => {
      setQuoteIndex((current) => (current + 1) % DAY_QUOTES.length)
    }, 18_000)
    return () => {
      window.clearInterval(clock)
      window.clearInterval(quotes)
    }
  }, [])

  const part = now ? dayPart(now.getHours()) : "afternoon"
  const theme = PART_THEME[part]
  const displayName = String(name || "").trim() || "there"
  const cells = useMemo(
    () => (now ? monthCells(now.getFullYear(), now.getMonth()) : []),
    [now],
  )

  const dateLabel = now
    ? now.toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : ""
  const timeLabel = now
    ? now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true })
    : ""

  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-2xl border p-4 sm:p-5 shadow-sm",
        theme.wrap,
        className,
      )}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold", theme.chip)}>
            <SunMedium className="h-3.5 w-3.5" />
            {now ? greetingFor(part) : "Welcome"}
            {timeLabel ? <span className="font-medium opacity-80">· {timeLabel}</span> : null}
          </div>
          <h2 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {now ? greetingFor(part) : "Welcome"}, {displayName}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{dateLabel || "Your workspace for today"}</p>
          {note ? <p className="mt-1 text-sm text-slate-500">{note}</p> : null}
          <div className={cn("mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5", theme.quote)}>
            <Quote className="mt-0.5 h-4 w-4 shrink-0 opacity-70" />
            <p className="text-sm leading-snug">{DAY_QUOTES[quoteIndex]}</p>
          </div>
          {action ? <div className="mt-3">{action}</div> : null}
        </div>

        <div className="w-full shrink-0 rounded-xl border border-white/80 bg-white/75 p-3 shadow-sm lg:w-[280px]">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">
              {now
                ? now.toLocaleDateString("en-IN", { month: "long", year: "numeric" })
                : "Calendar"}
            </p>
            <p className="text-[11px] font-medium text-slate-500">Today</p>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((label) => (
              <div key={label} className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {label}
              </div>
            ))}
            {cells.map((day, index) => {
              const isToday = Boolean(now && day === now.getDate())
              return (
                <div
                  key={`${day ?? "empty"}-${index}`}
                  className={cn(
                    "flex h-7 items-center justify-center rounded-md text-[11px] font-medium",
                    day ? "text-slate-700" : "text-transparent",
                    isToday && theme.today,
                  )}
                >
                  {day ?? ""}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
