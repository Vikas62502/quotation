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
        "relative mb-3 sm:mb-4 overflow-hidden rounded-xl border shadow-sm",
        colors.wrap,
        className,
      )}
    >
      <div className={DEALER_STRIP_TONES[tone]} />
      <div className="relative flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
          {Icon ? (
            <div
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-xl text-white shadow-md",
                DEALER_ICON_BADGE_TONES[tone],
              )}
            >
              <Icon className="size-4" />
            </div>
          ) : null}
          <div className="min-w-0">
            <h1 className={cn("text-base font-semibold tracking-tight sm:text-lg", colors.title)}>{title}</h1>
            {description ? (
              <p className={cn("mt-0.5 text-[11px] leading-snug", colors.description)}>{description}</p>
            ) : null}
          </div>
        </div>
        {action}
      </div>
    </div>
  )
}