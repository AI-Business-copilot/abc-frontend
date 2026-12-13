import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useParams } from "react-router-dom";
import { expect, it } from "vitest";
import { PayosReturnBoundary } from "@/pages/sales/payos-return-boundary";

const id = "11111111-1111-4111-8111-111111111111";
function Destination() {
  const { id } = useParams();
  const location = useLocation();
  return <div>Đơn {id} · {location.state?.paymentMethod} · {new URLSearchParams(location.search).get("cancel")}</div>;
}
function open(entry: string) {
  render(<MemoryRouter initialEntries={[entry]}><Routes><Route element={<PayosReturnBoundary />}>
    <Route path="/" element={<p>Trang chủ</p>} />
    <Route path="/sales/:id" element={<Destination />} />
    <Route path="*" element={<p>Trang khác</p>} />
  </Route></Routes></MemoryRouter>);
}

it("restores the correct sale from the configured root URL without treating return status as paid", async () => {
  open(`/?payosSaleId=${id}&orderCode=123&status=PAID`);
  expect(await screen.findByText(`Đơn ${id} · BANK_TRANSFER ·`)).toBeInTheDocument();
  expect(screen.queryByText("Trang chủ")).not.toBeInTheDocument();
});

it("handles cancellation from a custom configured page and preserves the provider query", async () => {
  open(`/payment/cancel?payosSaleId=${id}&cancel=true&status=CANCELLED`);
  expect(await screen.findByText(`Đơn ${id} · BANK_TRANSFER · true`)).toBeInTheDocument();
});

it("keeps ordinary visits to the home page unchanged", () => {
  open("/?source=pos");
  expect(screen.getByText("Trang chủ")).toBeInTheDocument();
});

it("ignores malformed redirect IDs instead of navigating to an arbitrary path", () => {
  open("/?payosSaleId=https%3A%2F%2Fexample.test%2Foutside&status=PAID");
  expect(screen.getByText("Trang chủ")).toBeInTheDocument();
});

it("keeps an existing direct sale callback route working", () => {
  open(`/sales/${id}?orderCode=123`);
  expect(screen.getByText(new RegExp(`Đơn ${id}`))).toBeInTheDocument();
});
