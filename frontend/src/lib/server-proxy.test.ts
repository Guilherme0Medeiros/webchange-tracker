// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxyRequest } from "@/lib/server-proxy";

beforeEach(() => { vi.stubEnv("API_ORIGIN", "https://api.example.test"); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("same origin API proxy", () => {
  it("forwards csrf and session cookies and preserves multiple secure cookies", async () => {
    const headers = new Headers({ "Content-Type": "application/json" });
    headers.append("Set-Cookie", "__Host-WebChangeRadar.Auth=session; Path=/; Secure; HttpOnly; SameSite=Strict");
    headers.append("Set-Cookie", "__Host-WebChangeRadar.Csrf=csrf; Path=/; Secure; HttpOnly; SameSite=Strict");
    const fetcher = vi.fn().mockResolvedValue(new Response('{}', { headers }));
    vi.stubGlobal("fetch", fetcher);
    const result = await proxyRequest(new Request("https://front.test/api/auth/login?test=1", {
      method: "POST", body: '{"email":"example@test"}', headers: { Cookie: "session=old", "X-CSRF-TOKEN": "csrf", "Content-Type": "application/json", Authorization: "Bearer unwanted" }
    }), ["auth", "login"]);
    expect(fetcher.mock.calls[0][0].href).toBe("https://api.example.test/api/auth/login?test=1");
    const options = fetcher.mock.calls[0][1];
    expect(options.headers.get("cookie")).toBe("session=old");
    expect(options.headers.get("x-csrf-token")).toBe("csrf");
    expect(options.headers.has("authorization")).toBe(false);
    expect(result.headers.getSetCookie()).toHaveLength(2);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
  });

  it("replaces caller supplied client headers only with authenticated Vercel data", async () => {
    vi.stubEnv("VERCEL", "1"); vi.stubEnv("API_PROXY_TOKEN", "proxy-secret");
    const fetcher = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal("fetch", fetcher);
    await proxyRequest(new Request("https://front.test/api/auth/me", { headers: {
      "x-forwarded-for": "203.0.113.9", "X-Radar-Client-IP": "1.1.1.1", "X-Radar-Proxy-Token": "spoofed"
    } }), ["auth", "me"]);
    expect(fetcher.mock.calls[0][1].headers.get("X-Radar-Client-IP")).toBe("203.0.113.9");
    expect(fetcher.mock.calls[0][1].headers.get("X-Radar-Proxy-Token")).toBe("proxy-secret");
  });

  it("never forwards credentials for readiness or follows upstream redirects", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { Location: "https://other.test" } }));
    vi.stubGlobal("fetch", fetcher);
    const response = await proxyRequest(new Request("https://front.test/api/service-status", { headers: { Cookie: "private=1" } }), [], true);
    expect(response.status).toBe(503);
    expect(fetcher.mock.calls[0][1].headers.has("cookie")).toBe(false);
    expect(fetcher.mock.calls[0][1].redirect).toBe("manual");
  });

  it("keeps the local email confirmation redirect working", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { Location: "/dashboard" } })));
    const response = await proxyRequest(new Request("https://front.test/api/notifications/confirm-email?token=abc"), ["notifications", "confirm-email"]);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/dashboard");
  });

  it("rejects path escapes and hides transport errors", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("private-token"));
    vi.stubGlobal("fetch", fetcher);
    expect((await proxyRequest(new Request("https://front.test/api/test"), ["..", "internal"])).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
    const response = await proxyRequest(new Request("https://front.test/api/test"), ["test"]);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private-token");
  });
});
