import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--erp-primary)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-[var(--erp-primary)] text-white hover:bg-[var(--erp-primary-hover)]",
        outline:
          "border border-[var(--erp-border-strong)] bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-[var(--erp-primary)]",
        ghost: "text-slate-600 hover:bg-emerald-50/60 hover:text-[var(--erp-primary)]",
        secondary: "bg-emerald-50 text-[var(--erp-primary)] hover:bg-emerald-100",
        destructive: "bg-[#c1121f] text-white hover:bg-[#991b1b]",
        link: "text-[var(--erp-primary)] underline-offset-4 hover:underline hover:text-[#c1121f]",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-6 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp className={cn(buttonVariants({ variant, size, className }), "erp-button", `erp-button-${variant || "default"}`)} {...props} />
  );
}
