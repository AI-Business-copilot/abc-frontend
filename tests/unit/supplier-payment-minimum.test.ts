import { expect, it } from "vitest";
import { supplierPaymentMinimum, assertSupplierPaymentMinimum } from "@/pages/purchases/payment-policy";
import { moneyInputError } from "@/pages/purchases/purchase-input";

it.each([
  [20000, 20000], [100000, 100000], [100000.01, 50000],
  [200000, 50000], [500000, 50000], [999999.99, 50000],
  [1000000, 100000], [1999999.99, 100000],
  [2000000, 500000], [3000000, 500000], [9999999.99, 500000],
  [10000000, 1000000], [19999999.99, 1000000], [20000000, 5000000],
])("uses the outstanding balance %s for minimum %s", (value, minimum) => {
  expect(supplierPaymentMinimum(value)).toBe(minimum);
  expect(() => assertSupplierPaymentMinimum(String(minimum - 0.01), String(value))).toThrow();
  for (const amount of [0, minimum, value]) {
    expect(() => assertSupplierPaymentMinimum(String(amount), String(value))).not.toThrow();
  }
});

it("allows the requested partial payments for 200k, 500k and 1m receipts", () => {
  for (const value of ["200000", "500000"]) {
    for (const amount of ["50000", "100000", "150000", "200000"]) {
      expect(() => assertSupplierPaymentMinimum(amount, value)).not.toThrow();
    }
  }
  for (const amount of ["200000", "500000"]) {
    expect(() => assertSupplierPaymentMinimum(amount, "1000000")).not.toThrow();
  }
});

it("recalculates the tier from remaining debt and accepts 75k against a remaining 500k", () => {
  expect(supplierPaymentMinimum("5600000")).toBe(500000);
  expect(supplierPaymentMinimum("600000")).toBe(50000);
  expect(supplierPaymentMinimum("500000")).toBe(50000);
  expect(() => assertSupplierPaymentMinimum("75000", "500000")).not.toThrow();
  expect(moneyInputError("75000", String(supplierPaymentMinimum("500000")), "500000")).toBe("");
  expect(() => assertSupplierPaymentMinimum("49999", "500000")).toThrow();
  expect(supplierPaymentMinimum("200000")).toBe(50000);
  expect(supplierPaymentMinimum("100000")).toBe(100000);
  expect(() => assertSupplierPaymentMinimum("50000", "100000")).toThrow();
  expect(() => assertSupplierPaymentMinimum("100000", "100000")).not.toThrow();
  expect(() => assertSupplierPaymentMinimum("20000", "20000")).not.toThrow();
});
