type Connection = "idle" | "waiting" | "unavailable";
let state: Connection = "idle";
const listeners = new Set<() => void>();
let pending: Promise<void> | undefined;
let readyUntil = 0;
export const connectionSnapshot = () => state;
export const connectionServerSnapshot = () => "idle" as const;
export function subscribeConnection(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function update(value: Connection) { state = value; listeners.forEach(listener => listener()); }
export function forgetServiceReadiness() { readyUntil = 0; }

export function ensureServiceReady(): Promise<void> {
  if (Date.now() < readyUntil) return Promise.resolve();
  if (pending) return pending;
  pending = waitForService().finally(() => { pending = undefined; });
  return pending;
}

async function waitForService() {
  const notice = setTimeout(() => update("waiting"), 3_000);
  const deadline = Date.now() + 90_000;
  try {
    while (Date.now() < deadline) {
      try {
        const response = await fetch("/api/service-status", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        const body = response.ok ? await response.json() : null;
        if (body?.service === "WebChangeRadar.Api" && body.status === "ready") {
          readyUntil = Date.now() + 30_000;
          update("idle");
          return;
        }
      } catch { /* Retry only readiness probes, never a submitted action. */ }
      await new Promise(resolve => setTimeout(resolve, 2_000));
    }
    update("unavailable");
    throw new Error("O serviço demorou para responder. Aguarde e tente novamente.");
  } finally { clearTimeout(notice); }
}
