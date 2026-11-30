import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary/90",
        secondary:
          "border-[#262626] bg-[#1a1a1a] text-[#a3a3a3]",
        destructive:
          "border-red-500/25 bg-red-500/10 text-red-400",
        success:
          "border-emerald-500/25 bg-emerald-500/10 text-emerald-400",
        warning:
          "border-amber-500/25 bg-amber-500/10 text-amber-300",
        info:
          "border-sky-500/25 bg-sky-500/10 text-sky-400",
        outline:
          "border-[#2a2a2a] bg-transparent text-[#d4d4d4]",
        ghost:
          "border-transparent bg-transparent text-[#a3a3a3] hover:bg-[#1e1e1e] hover:text-[#e5e5e5]",
        link:
          "border-transparent bg-transparent text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
