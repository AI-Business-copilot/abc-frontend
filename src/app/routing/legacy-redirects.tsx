import { Navigate, useLocation } from "react-router-dom";

export function LegacyPurchaseRedirect() {
  const location = useLocation();
  return <Navigate replace to={`${location.pathname.replace(/^\/app\/orders/, "/purchases")}${location.search}${location.hash}`} />;
}

export function LegacySalesRedirect({ tab }: { tab: "products" | "why" }) {
  const location = useLocation();
  const query = new URLSearchParams(location.search);
  query.set("tab", tab);
  return <Navigate replace to={`/app/sales-results?${query}${location.hash}`} />;
}

export function LegacyTodayRedirect() {
  const location = useLocation();
  return <Navigate replace to={`/app/today${location.search}${location.hash}`} />;
}

export function LegacyScenarioRedirect() {
  const location = useLocation();
  return <Navigate replace to={`/app/scenarios${location.search}${location.hash}`} />;
}
