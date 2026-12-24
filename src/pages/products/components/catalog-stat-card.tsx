import { Icon } from "@/pages/products/ui-icon";
import type { ReactNode } from "react";

export function StatCard({
  label,
  value,
  suffix,
  icon,
  children,
  tone = 'default',
}: {
  label: string;
  value: string;
  suffix?: string;
  icon: string;
  children?: ReactNode;
  tone?: 'default' | 'warning';
}) {
  const warning = tone === 'warning';
  return (
    <div
      className={[
        'rounded-xl border p-4 flex flex-col justify-between min-h-[126px]',
        warning ? 'bg-[#fff6f6] border-[#fbd5d5]' : 'bg-white border-[#e8eaf0]',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p
            className={[
              'text-[12px] font-semibold tracking-[0.08em] uppercase',
              warning ? 'text-[#b42318]' : 'text-[#5f6b7a]',
            ].join(' ')}
          >
            {label}
          </p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className={['text-[26px] leading-none font-bold', warning ? 'text-[#b42318]' : 'text-[#111827]'].join(' ')}>
              {value}
            </span>
            {suffix && <span className={['text-[12px]', warning ? 'text-[#b42318]' : 'text-[#5f6b7a]'].join(' ')}>{suffix}</span>}
          </div>
        </div>
        <span
          className={[
            'w-10 h-10 shrink-0 rounded-lg grid place-items-center',
            warning ? 'bg-[#fee4e2] text-[#b42318]' : 'bg-[#ecfdf5] text-[var(--erp-primary)]',
          ].join(' ')}
        >
          <Icon name={icon} className="text-[20px]" />
        </span>
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}
