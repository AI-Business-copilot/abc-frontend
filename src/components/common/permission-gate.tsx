import type { ReactNode } from "react";

import { usePermissions } from "@/hooks/use-permissions";

export function PermissionGate({
  permission,
  children,
  fallback,
}: {
  permission: string;
  children: ReactNode;
  /** Rendered when the permission is missing. Pass `null` to render nothing; omit it to render nothing too. */
  fallback?: ReactNode;
}) {
  const { can } = usePermissions();

  // F10: thieu quyen thi an luon, khong hien thong bao.
  if (can(permission)) return children;
  if (fallback !== undefined) return fallback;

  return null;
}
