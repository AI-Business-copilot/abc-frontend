import type { CatalogIntent, SlotSpec } from "@/api/assistant";

export type Values = Record<string, string>;

const METRIC_WORD: Record<string, string> = { netRevenue: "doanh thu", grossProfit: "lợi nhuận gộp", unitsSold: "số lượng bán" };

export const optionLabel = (spec: SlotSpec, value: string) => spec.options?.find((option) => option.value === value)?.label ?? value;

/** What each input starts as, taken from the catalog so the screen and the server agree on the defaults. */
export function defaultValues(intent: CatalogIntent, given: Record<string, unknown> = {}): Values {
  const values: Values = {};
  for (const spec of intent.slots) {
    const value = given[spec.key];
    values[spec.key] = value === undefined || value === null ? spec.default ?? "" : String(value);
  }
  if (typeof given.from === "string" && typeof given.to === "string") { values.from = given.from; values.to = given.to; values.period = "custom"; }
  return values;
}

/** The values to send: custom periods carry their two dates, empty values are left out so the server's defaults apply. */
export function toSlots(intent: CatalogIntent, values: Values): Record<string, unknown> {
  const slots: Record<string, unknown> = {};
  for (const spec of intent.slots) {
    const value = values[spec.key];
    if (value !== undefined && value !== "") slots[spec.key] = value;
  }
  if (values.period === "custom") { slots.from = values.from; slots.to = values.to; }
  return slots;
}

const dateText = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** The question as the owner would read it, with the chosen values filled in. */
export function fillQuestion(intent: CatalogIntent, values: Values, itemLabel?: string, template = intent.questions[0]): string {
  const periodSpec = intent.slots.find((spec) => spec.key === "period");
  const period = values.period === "custom" && values.from && values.to ? (values.from === values.to ? dateText(values.from) : `${dateText(values.from)} – ${dateText(values.to)}`)
    : periodSpec ? optionLabel(periodSpec, values.period ?? "").toLocaleLowerCase("vi") : "";
  return template
    .replaceAll("{period}", period).replaceAll("{item}", itemLabel ?? "sản phẩm đã chọn").replaceAll("{topN}", values.topN ?? "5")
    .replaceAll("{horizon}", values.horizon ?? "7").replaceAll("{metric}", METRIC_WORD[values.metric ?? "netRevenue"] ?? "")
    .replaceAll("{discount}", values.discount ?? "10").replaceAll("{days}", values.days ?? "30")
    .replace(/\s+/g, " ").replace(/\s+([?,.])/g, "$1").trim().replace(/^./u, (first) => first.toLocaleUpperCase("vi"));
}

/** Missing required inputs, in the words the form uses. */
export function missingInputs(intent: CatalogIntent, values: Values): string[] {
  return intent.slots.filter((spec) => spec.required && !values[spec.key]).map((spec) => spec.label);
}
