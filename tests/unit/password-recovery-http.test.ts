import { afterEach, beforeEach, expect, it, vi } from "vitest";

let stopAuth: (() => Promise<void>) | undefined;
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_SUPABASE_URL", "https://recovery-test.supabase.co");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-public-key");
  window.history.replaceState(null, "", "/login");
});
afterEach(async () => {
  await stopAuth?.();
  vi.unstubAllEnvs();
});

it("sends browser-independent recovery mail, accepts its tokens and updates the password using the real SDK", async () => {
  const user = { id: "recovery-user", email: "person@gmail.com", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01T00:00:00Z" };
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
    new Response(JSON.stringify(init?.method === "POST" ? {} : user), { status: 200, headers: { "Content-Type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const { sendPasswordReset, updatePassword } = await import("@/services/auth.service");
  const { completeAuthCallback } = await import("@/services/auth-callback.service");
  const { supabase } = await import("@/lib/supabase");
  stopAuth = () => supabase.auth.stopAutoRefresh();

  await sendPasswordReset(" Person@Gmail.com ");
  const [request, init] = fetchMock.mock.calls[0];
  const requestUrl = new URL(String(request));
  expect(requestUrl.pathname).toBe("/auth/v1/recover");
  expect(requestUrl.searchParams.get("redirect_to")).toBe(`${window.location.origin}/auth/callback`);
  const body = JSON.parse(String(init?.body));
  expect(body.email).toBe("person@gmail.com");
  expect(body.code_challenge).toBeNull();
  expect(body.code_challenge_method).toBeNull();
  expect(Object.keys(window.localStorage).some(key => key.includes("code-verifier"))).toBe(false);

  const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const now = Math.floor(Date.now() / 1000);
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, exp: now + 3600, iat: now })}.${encode("signature")}`;
  const callback = new URL(`${window.location.origin}/auth/callback#access_token=${token}&refresh_token=email-refresh&type=recovery`);
  const result = await completeAuthCallback(callback);
  expect(result.isRecovery).toBe(true);
  expect(result.session.user.id).toBe(user.id);

  await updatePassword("NewPassword12!");
  const update = fetchMock.mock.calls.find(([, options]) => options?.method === "PUT");
  expect(new URL(String(update?.[0])).pathname).toBe("/auth/v1/user");
  expect(JSON.parse(String(update?.[1]?.body))).toMatchObject({ password: "NewPassword12!" });
  expect(new Headers(update?.[1]?.headers).get("Authorization")).toBe(`Bearer ${token}`);

  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { skipBrowserRedirect: true, redirectTo: `${window.location.origin}/auth/callback` } });
  expect(error).toBeNull();
  const oauthUrl = new URL(data.url!);
  expect(oauthUrl.searchParams.get("code_challenge_method")).toBe("s256");

  // The callback clears window.location before exchange; its captured flow ID
  // must still select the verifier generated for this Google login.
  const googleCallback = new URL(oauthUrl.searchParams.get("redirect_to")!);
  googleCallback.searchParams.set("code", "google-auth-code");
  fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({
    access_token: token, refresh_token: "google-refresh", token_type: "bearer", expires_in: 3600, user,
  }), { status: 200, headers: { "Content-Type": "application/json" } }));
  expect((await completeAuthCallback(googleCallback)).isRecovery).toBe(false);
  const exchange = fetchMock.mock.calls.find(([url]) => String(url).includes("grant_type=pkce"));
  expect(exchange).toBeDefined();
  expect(JSON.parse(String(exchange?.[1]?.body))).toMatchObject({ auth_code: "google-auth-code", code_verifier: expect.any(String) });
  expect(JSON.parse(String(exchange?.[1]?.body)).code_verifier.length).toBeGreaterThan(10);
});
