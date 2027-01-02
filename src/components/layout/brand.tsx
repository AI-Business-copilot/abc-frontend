import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";

interface BrandProps {
  compact?: boolean;
  tone?: "light" | "dark" | "inverse";
  className?: string;
  to?: string;
  ariaLabel?: string;
}

export function Brand({ compact = false, tone = "light", className, to = "/", ariaLabel = "ABC Copilot trang chủ" }: BrandProps) {
  const isDark = tone === "dark";
  const isInverse = tone === "inverse";
  const ruleColor = isInverse ? "bg-[#f3edf1]" : isDark ? "bg-[#34d399]" : "bg-[var(--erp-primary)]";
  const subtitleColor = isInverse ? "text-[#f3edf1]" : isDark ? "text-[#34d399]" : "text-[var(--erp-primary)]";
  return (
    <Link aria-label={ariaLabel} className={cn("inline-flex items-center gap-2.5 group select-none", className)} to={to}>
      <div className="flex flex-col items-start leading-none">
        <span className={cn("abc-brand-title text-[22px] font-black tracking-tight font-sans group-hover:scale-102 transition-transform", isInverse ? "text-white" : "text-[#c1121f]")}>
          ABC
        </span>
        <div className="flex items-center gap-1 mt-0.5">
          <span className={cn("abc-brand-rule w-2 h-[1.5px]", ruleColor)} />
          <span
            className={cn(
              "abc-brand-subtitle text-[12px] font-black uppercase tracking-wider",
              subtitleColor,
            )}
          >
            AI BUSINESS COPILOT
          </span>
          <span className={cn("abc-brand-rule w-2 h-[1.5px]", ruleColor)} />
        </div>
      </div>
      {!compact && (
        <span
          className={cn(
            "hidden md:inline-block pl-2 text-[12px] font-semibold uppercase tracking-wider",
            isInverse
              ? "border-l border-white/20 text-[#f3edf1]"
              : isDark
              ? "border-l border-white/20 text-[#9db3a8]"
              : "border-l border-emerald-950/20 text-slate-500",
          )}
        >
          Kho FEFO & POS
        </span>
      )}
    </Link>
  );
}
