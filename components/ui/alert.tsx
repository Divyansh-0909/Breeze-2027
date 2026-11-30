import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const alertVariants = cva(
  "admin-squircle-card relative w-full border px-4 py-3 text-[13px] grid items-start gap-y-0.5 grid-cols-[0_1fr_auto] has-[>svg]:grid-cols-[16px_1fr_auto] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default:
          "border-[#262626] bg-[#141414] text-[#e5e5e5] [&_[data-slot=alert-description]]:text-[#a3a3a3]",
        destructive:
          "border-red-500/30 bg-[#1a1010] text-red-100 [&>svg]:text-red-400 [&_[data-slot=alert-title]]:text-red-300 [&_[data-slot=alert-description]]:text-red-200/90",
        success:
          "border-emerald-500/30 bg-[#0e1915] text-emerald-100 [&>svg]:text-emerald-400 [&_[data-slot=alert-title]]:text-emerald-300 [&_[data-slot=alert-description]]:text-emerald-200/90",
        warning:
          "border-amber-500/30 bg-[#1a160c] text-amber-100 [&>svg]:text-amber-400 [&_[data-slot=alert-title]]:text-amber-300 [&_[data-slot=alert-description]]:text-amber-200/90",
        info:
          "border-sky-500/30 bg-[#0d1720] text-sky-100 [&>svg]:text-sky-400 [&_[data-slot=alert-title]]:text-sky-300 [&_[data-slot=alert-description]]:text-sky-200/90",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "col-start-2 min-h-4 font-medium leading-5 tracking-[-0.01em]",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "col-start-2 grid justify-items-start gap-1 text-[12px] leading-relaxed [&_p]:leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn(
        "col-start-3 row-start-1 row-span-2 ml-3 flex items-center gap-1.5 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription, AlertAction, alertVariants }
