import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { LoadingScreen } from "@/components/common/loading-screen";
import { acceptInvitation } from "@/services/business.service";
import { getApplicationProfile } from "@/services/auth.service";
import { completeAuthCallback } from "@/services/auth-callback.service";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function CallbackPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const callbackUrl = `${window.location.origin}${location.pathname}${location.search}${location.hash}`;
  const pending = useRef<{ url: string; result: Promise<string> } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function finishAuthentication() {
      const url = new URL(callbackUrl);
      // Keep credentials only in this effect, including when verification fails.
      window.history.replaceState(window.history.state, "", url.pathname);
      const { isRecovery } = await completeAuthCallback(url);
      if (isRecovery) return "/reset-password";

      const invitationToken = url.searchParams.get("invitation_token");
      if (invitationToken) {
        await acceptInvitation(invitationToken);
        return "/app?invitation=accepted";
      }

      const profile = await getApplicationProfile();
      return profile.onboardingRequired ? "/onboarding" : "/app";
    }

    // React StrictMode replays effects; a one-time auth code must be consumed once.
    if (pending.current?.url !== callbackUrl) {
      setError("");
      pending.current = { url: callbackUrl, result: finishAuthentication() };
    }
    void pending.current.result.then((destination) => {
      if (active) navigate(destination, { replace: true });
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Không thể hoàn tất đăng nhập.");
    });

    return () => {
      active = false;
    };
  }, [navigate, callbackUrl]);

  if (error) {
    return <main className="callback-error"><div className="callback-error-card"><span className="eyebrow">CHƯA THỂ HOÀN TẤT</span><h1>Có vấn đề với liên kết</h1><Alert variant="destructive">{error}</Alert><div className="button-row"><Button onClick={() => navigate("/forgot-password")}>Gửi lại liên kết khôi phục</Button><Button onClick={() => navigate("/login")} variant="outline">Về trang đăng nhập</Button></div></div></main>;
  }
  return <LoadingScreen label="Đang xác thực tài khoản và thiết lập quyền…" />;
}
