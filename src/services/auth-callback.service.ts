import { supabase } from "@/lib/supabase";

const expiredLinkMessage = "Liên kết khôi phục không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu email khôi phục mới và mở liên kết mới nhất.";

export function hasAuthCallbackParams(url: URL) {
  const hash = new URLSearchParams(url.hash.slice(1));
  return ["code", "token_hash", "access_token", "refresh_token", "error", "error_description", "error_code"]
    .some((key) => url.searchParams.has(key) || hash.has(key));
}

export async function completeAuthCallback(url: URL) {
  const query = url.searchParams;
  const hash = new URLSearchParams(url.hash.slice(1));
  const param = (key: string) => query.get(key) ?? hash.get(key);
  const errorCode = param("error_code");
  const errorMessage = param("error_description") ?? param("error") ?? errorCode;
  if (errorMessage) {
    throw new Error(errorCode === "otp_expired" ? expiredLinkMessage : errorMessage);
  }

  let isRecovery = param("type") === "recovery" || query.get("mode") === "recovery";
  const code = param("code");
  const accessToken = param("access_token");
  const refreshToken = param("refresh_token");
  const tokenHash = param("token_hash");
  let session;

  if (tokenHash) {
    if (param("type") !== "recovery") throw new Error(expiredLinkMessage);
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
    if (error) throw error;
    session = data.session;
  } else if (code) {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") isRecovery = true;
    });
    try {
      // Preserve the verifier slot after CallbackPage clears the browser URL.
      const flowId = param("sb_flow_id");
      const { data, error } = await (flowId
        ? supabase.auth.exchangeCodeForSession(code, { flowId })
        : supabase.auth.exchangeCodeForSession(code));
      if (error) {
        if (error.code === "pkce_code_verifier_not_found" || error.code === "bad_code_verifier") {
          throw new Error("Không thể xác thực liên kết cũ trên trình duyệt này. Hãy mở bằng trình duyệt đã gửi yêu cầu hoặc yêu cầu email khôi phục mới.");
        }
        throw error;
      }
      session = data.session;
    } finally {
      subscription.unsubscribe();
    }
  } else if (accessToken || refreshToken) {
    if (!accessToken || !refreshToken) throw new Error(expiredLinkMessage);
    const { data, error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) throw error;
    session = data.session;
  } else {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    session = data.session;
  }

  if (!session) throw new Error("Không tìm thấy phiên đăng nhập. Liên kết có thể đã hết hạn. Vui lòng yêu cầu liên kết mới.");
  return { session, isRecovery };
}
