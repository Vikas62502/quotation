import { cn } from "@/lib/utils"

interface SolarLogoProps {
  className?: string
  size?: "sm" | "md" | "lg"
  showText?: boolean
}

export function SolarLogo({ className = "", size = "md" }: SolarLogoProps) {
  const sizes = {
    sm: "h-8",
    md: "h-9",
    lg: "h-14",
  }

  return (
    <div className={cn("flex items-center", className)}>
      {/* Chairbord Solar Logo */}
      <img
        src="/chairbord-solar-logo.png"
        alt="Chairbord Solar Logo"
        width={396}
        height={164}
        className={cn("w-auto max-w-full shrink-0 object-contain object-left", sizes[size])}
      />
    </div>
  )
}
