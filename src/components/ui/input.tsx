import type { InputHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

export function Input({
  className,
  type,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full rounded-md border border-[var(--erp-border-strong)] bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 focus:border-[var(--erp-primary)] focus:ring-2 focus:ring-[var(--erp-focus)] disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
