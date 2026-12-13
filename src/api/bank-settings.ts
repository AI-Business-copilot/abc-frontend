import { apiRequest } from "@/services/api.service";

export type BankAccountInput = { bankBin: string; accountNumber: string; accountName: string };
export type BankSettings = { banks: { bin: string; name: string }[]; automaticConfigured?: boolean; webhookUrl?: string | null; account: (BankAccountInput & { bankName: string }) | null };
export const bankSettingsApi = {
  get: () => apiRequest<BankSettings>("/businesses/payment-settings"),
  save: (account: BankAccountInput) => apiRequest<{ saved: boolean }>("/businesses/payment-settings", { method: "PUT", body: JSON.stringify(account) }),
};
