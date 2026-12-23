import { useId, type InputHTMLAttributes } from "react";
import { priceNumberError, type PriceNumberRules } from "./selling-price-validation";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "min" | "max" | "step"> & {
  value: string | number;
  rules: PriceNumberRules;
  error?: string;
};

export function SellingPriceNumberInput({ value, rules, error, className = "", id, "aria-describedby": describedBy, ...props }: Props) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const message = error ?? priceNumberError(value, rules);
  const errorId = `${inputId}-error`;
  return <span className="block">
    <input {...props} id={inputId} type="text" inputMode="decimal" autoComplete="off" maxLength={64}
      value={value} aria-invalid={Boolean(message)} aria-describedby={[describedBy, message ? errorId : ""].filter(Boolean).join(" ") || undefined}
      className={`${className} ${message ? "!border-red-500 !bg-red-50 focus:!border-red-600 focus:!ring-red-100" : ""}`} />
    {message && <span id={errorId} role="alert" className="mt-1.5 block text-xs font-medium leading-relaxed text-red-700">{message}</span>}
  </span>;
}
