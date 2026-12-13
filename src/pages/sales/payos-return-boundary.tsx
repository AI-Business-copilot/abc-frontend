import { Navigate, Outlet, useLocation } from "react-router-dom";

export function payosSaleReturnTarget(search: string) {
  const id = new URLSearchParams(search).get("payosSaleId");
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return `/sales/${id}`;
}

// Return/cancel query parameters restore navigation only. The backend verifies payment independently.
export function PayosReturnBoundary() {
  const location = useLocation();
  const target = payosSaleReturnTarget(location.search);
  if (target && location.pathname !== target) {
    return <Navigate replace to={{ pathname: target, search: location.search }} state={{ paymentMethod: "BANK_TRANSFER" }} />;
  }
  return <Outlet />;
}
