import { beforeEach, expect, it, vi } from "vitest";
import { salesApi } from "@/api/sales";
import { apiRequest } from "@/services/api.service";

vi.mock("@/services/api.service", () => ({ apiRequest: vi.fn(async () => ({ items: [], total: 0, categories: [] })) }));
beforeEach(() => vi.mocked(apiRequest).mockClear());

it("requests only listed positive prices for POS browsing, keyword searches and barcode scans", async () => {
  const signal = new AbortController().signal;
  for (const search of ["", "Nước", "8931234567890"]) {
    await salesApi.variants(search, "drinks", { signal, includeCategories: false });
    const [url, options] = vi.mocked(apiRequest).mock.lastCall!;
    const parsed = new URL(url, "http://localhost");
    expect(parsed.pathname).toBe("/inventory/variants");
    expect(parsed.searchParams.get("pricedOnly")).toBe("true");
    expect(parsed.searchParams.get("search")).toBe(search);
    expect(parsed.searchParams.get("categoryId")).toBe("drinks");
    expect(parsed.searchParams.get("includeCategories")).toBe("false");
    expect(options?.signal).toBe(signal);
  }
});

it("sends customer cash separately from the sale amount and omits it for bank transfers", async () => {
  await salesApi.pay("order", "CASH", "150000.00", "", "200000.00");
  let [url, options] = vi.mocked(apiRequest).mock.lastCall!;
  expect(url).toBe("/sales/orders/order/payments");
  expect(JSON.parse(options!.body as string)).toEqual({ confirmed: true, paymentMethod: "CASH", amount: "150000.00", cashReceived: "200000.00" });
  await salesApi.pay("order", "BANK_TRANSFER", "150000.00", "FT-1", "200000.00");
  [, options] = vi.mocked(apiRequest).mock.lastCall!;
  expect(JSON.parse(options!.body as string)).toEqual({ confirmed: true, paymentMethod: "BANK_TRANSFER", amount: "150000.00", paymentReference: "FT-1" });
});

it("requests compact invoice lists and can load a receipt without its stock ledger", async () => {
  await salesApi.orders({ status: "COMPLETED", page: 2 });
  let [url] = vi.mocked(apiRequest).mock.lastCall!;
  const query = new URL(url, "http://localhost").searchParams;
  expect(query.get("compact")).toBe("true");
  expect(query.get("status")).toBe("COMPLETED");
  expect(query.get("page")).toBe("2");
  const signal = new AbortController().signal;
  await salesApi.order("order", { includeLedger: false, signal });
  expect(apiRequest).toHaveBeenLastCalledWith("/sales/orders/order?includeLedger=false", { signal });
  await salesApi.order("order", { includeLedger: true });
  [url] = vi.mocked(apiRequest).mock.lastCall!;
  expect(url).toBe("/sales/orders/order");
});
