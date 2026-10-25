import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("service startup", () => {
  it("shares startup probes, shows the wait notice and recovers", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ service: "WebChangeRadar.Api", status: "ready" })));
    vi.stubGlobal("fetch", fetcher);
    const service = await import("@/lib/service-connection");
    const first = service.ensureServiceReady();
    expect(service.ensureServiceReady()).toBe(first);
    await vi.advanceTimersByTimeAsync(3_100);
    expect(service.connectionSnapshot()).toBe("waiting");
    await vi.advanceTimersByTimeAsync(1_000);
    await first;
    expect(service.connectionSnapshot()).toBe("idle");
    await service.ensureServiceReady();
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls.every(([url]) => url === "/api/service-status")).toBe(true);
  });

  it("stops waiting and lets a later user attempt recover", async () => {
    const fetcher = vi.fn().mockRejectedValue(new TypeError("network"));
    vi.stubGlobal("fetch", fetcher);
    const service = await import("@/lib/service-connection");
    const pending = expect(service.ensureServiceReady()).rejects.toThrow("demorou");
    await vi.advanceTimersByTimeAsync(92_000);
    await pending;
    expect(service.connectionSnapshot()).toBe("unavailable");
    fetcher.mockResolvedValue(new Response(JSON.stringify({ service: "WebChangeRadar.Api", status: "ready" })));
    await service.ensureServiceReady();
    expect(service.connectionSnapshot()).toBe("idle");
  });
});
