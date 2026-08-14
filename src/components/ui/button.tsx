import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cn } from "@/src/lib/utils"

const buttonVariants = "inline-flex items-center justify-center whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  asChild?: boolean
  variant?: "default" | "accent" | "destructive" | "outline" | "secondary" | "ghost" | "link"
  size?: "default" | "sm" | "lg" | "icon"
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"

    // Primary is a single near-black (slate-900), inverted to near-white in dark mode; blue is reserved for accents.
    let variantClass = "bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-50 dark:text-slate-900 dark:hover:bg-slate-200"
    // Brand-forward call to action, for the pages where the primary sits on a
    // dark canvas and the near-white default reads as a slab competing with the
    // blue of the logo and icons. Defined here, once, rather than as a colour
    // override at the call site.
    if (variant === "accent") variantClass = "bg-blue-600 text-white hover:bg-blue-500"
    if (variant === "destructive") variantClass = "bg-red-600 text-white hover:bg-red-700 dark:hover:bg-red-500"
    if (variant === "outline") variantClass = "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
    if (variant === "secondary") variantClass = "bg-slate-100 text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
    if (variant === "ghost") variantClass = "text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
    if (variant === "link") variantClass = "text-blue-600 underline-offset-4 hover:underline dark:text-blue-400"

    let sizeClass = "h-10 px-4 py-2"
    if (size === "sm") sizeClass = "h-9 px-3"
    if (size === "lg") sizeClass = "h-11 px-8"
    if (size === "icon") sizeClass = "h-10 w-10"

    return (
      <Comp
        className={cn(buttonVariants, variantClass, sizeClass, className)}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button }
