import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";

export function Brand({ compact = false, tone = "light" }: { compact?: boolean; tone?: "light" | "dark" }) {
  const isDark = tone === "dark";
  return (
    <Link aria-label="ABC Copilot trang chủ" className="inline-flex items-center gap-2.5 group select-none" to="/">
      <div className="flex flex-col items-start leading-none">
        <span className="text-[22px] font-black tracking-tight text-[#c1121f] font-sans group-hover:scale-102 transition-transform">
          ABC
        </span>
        <div className="flex items-center gap-1 mt-0.5">
          <span className={cn("w-2 h-[1.5px]", isDark ? "bg-[#34d399]" : "bg-[var(--erp-primary)]")} />
          <span
            className={cn(
              "text-[12px] font-black uppercase tracking-wider",
              isDark ? "text-[#34d399]" : "text-[var(--erp-primary)]",
            )}
          >
            AI BUSINESS COPILOT
          </span>
          <span className={cn("w-2 h-[1.5px]", isDark ? "bg-[#34d399]" : "bg-[var(--erp-primary)]")} />
        </div>
      </div>
      {!compact && (
        <span
          className={cn(
            "hidden md:inline-block pl-2 text-[12px] font-semibold uppercase tracking-wider",
            isDark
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
