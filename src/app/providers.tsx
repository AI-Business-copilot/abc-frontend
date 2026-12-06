import { useEffect, useState, type ReactNode } from "react";
import { RouterProvider } from "react-router-dom";

import { AuthProvider } from "@/hooks/use-auth";
import { ConfirmProvider } from "@/components/common/confirm-provider";
import { router } from "@/app/router";
import { hasAuthCallbackParams } from "@/services/auth-callback.service";

export function Providers({ children: _children }: { children?: ReactNode }) {
  // Supabase falls back to Site URL when a redirect URL isn't allowlisted.
  // Preserve the complete callback when that URL is / or /reset-password.
  const [entryUrl] = useState(() => new URL(window.location.href));
  const [redirecting, setRedirecting] = useState(() =>
    entryUrl.pathname !== "/auth/callback" && hasAuthCallbackParams(entryUrl),
  );
  useEffect(() => {
    if (redirecting) {
      void router.navigate(`/auth/callback${entryUrl.search}${entryUrl.hash}`, { replace: true })
        .then(() => setRedirecting(false));
    }
  }, [entryUrl, redirecting]);

  return (
    <AuthProvider>
      <ConfirmProvider>
        {redirecting
          ? <main role="status" className="grid min-h-screen place-items-center text-slate-600">Đang xác thực liên kết…</main>
          : <RouterProvider router={router} />}
      </ConfirmProvider>
    </AuthProvider>
  );
}
