import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import {
  DEALER_HERO_TONES,
  DEALER_ICON_BADGE_TONES,
  DEALER_STRIP_TONES,
  type DealerHeroTone,
} from "@/lib/dealer-portal-ui"
import { cn } from "@/lib/utils"

export function DealerPageHero({
  tone,
  title,
  description,
  action,
  icon: Icon,
  className,
}: {
  tone: DealerHeroTone
  title: string
  description?: string
  action?: ReactNode
  icon?: LucideIcon
  className?: string
}) {
  const colors = DEALER_HERO_TONES[tone]
  return (
    <div
      className={cn(
        "relative mb-2 overflow-hidden rounded-xl border shadow-sm sm:mb-4",
        colors.wrap,
        className,
      )}
    >
      <div className={cn(DEALER_STRIP_TONES[tone], "max-sm:h-0.5")} />
      <div className="relative flex items-center justify-between gap-2 p-2.5 sm:gap-3 sm:p-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          {Icon ? (
            <div
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg text-white shadow-md sm:size-9 sm:rounded-xl",
                DEALER_ICON_BADGE_TONES[tone],
              )}
            >
              <Icon className="size-3.5 sm:size-4" />
            </div>
          ) : null}
          <div className="min-w-0">
            <h1 className={cn("truncate text-sm font-semibold tracking-tight sm:text-lg", colors.title)}>
              {title}
            </h1>
            {description ? (
              <p className={cn("mt-0.5 hidden text-[11px] leading-snug sm:block", colors.description)}>
                {description}
              </p>
            ) : null}
          </div>
        </div>
        {action ? <div className="shrink-0 [&_button]:h-8 [&_button]:px-3 [&_button]:text-xs sm:[&_button]:h-9 sm:[&_button]:px-4 sm:[&_button]:text-sm">{action}</div> : null}
      </div>
    </div>
  )
}