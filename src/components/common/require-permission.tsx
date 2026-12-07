import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";

import { usePermissions } from "@/hooks/use-permissions";

/**
 * F10: guard im lang. Nguoi goi thieu quyen bi day ve `/app` ma khong hien
 * thong bao "khong co quyen".
 */
export function RequirePermission({
  permissions,
  children,
}: {
  /** All of these permissions are needed. */
  permissions: string[];
  children: ReactNode;
}) {
  const { can } = usePermissions();
  if (permissions.every((permission) => can(permission))) return <>{children}</>;
  return <Navigate replace to="/app" />;
}
