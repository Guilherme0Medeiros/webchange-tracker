import { isIP } from "node:net";

export function backendOrigin() {
  const url = new URL(process.env.API_ORIGIN ?? "https://localhost:7010");
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/")
    throw new Error("API_ORIGIN must be an HTTPS origin without credentials or a path.");
  return url.origin;
}

const unavailable = () => Response.json({ title: "O serviço está indisponível no momento. Aguarde e tente novamente." },
  { status: 503, headers: { "Cache-Control": "no-store", "Content-Type": "application/problem+json" } });

export async function proxyRequest(request: Request, path: string[], readiness = false) {
  try {
    if (path.some(segment => segment === "." || segment === ".." || /[\\/]/.test(segment)))
      return new Response(null, { status: 400 });
    const target = new URL(readiness ? "/health/ready" : `/api/${path.map(encodeURIComponent).join("/")}`, backendOrigin());
    if (!readiness) target.search = new URL(request.url).search;
    const headers = new Headers({ Accept: "application/json" });
    if (!readiness) {
      for (const name of ["cookie", "content-type", "x-csrf-token"])
        if (request.headers.has(name)) headers.set(name, request.headers.get(name)!);
      // Vercel overwrites x-forwarded-for at its ingress. Ignore it outside Vercel.
      const ip = request.headers.get("x-forwarded-for")?.trim();
      if (process.env.VERCEL === "1" && process.env.API_PROXY_TOKEN && ip && isIP(ip)) {
        headers.set("X-Radar-Client-IP", ip);
        headers.set("X-Radar-Proxy-Token", process.env.API_PROXY_TOKEN);
      }
    }
    const upstream = await fetch(target, {
      method: request.method, headers, cache: "no-store", redirect: "manual",
      signal: AbortSignal.timeout(readiness ? 8_000 : 25_000),
      ...(!["GET", "HEAD"].includes(request.method) ? { body: await request.arrayBuffer() } : {}),
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      if (request.method === "GET" && path.join("/") === "notifications/confirm-email" &&
          upstream.headers.get("location") === "/dashboard")
        return new Response(null, { status: 302, headers: { Location: "/dashboard", "Cache-Control": "no-store" } });
      return unavailable();
    }
    const outgoing = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "retry-after"])
      if (upstream.headers.has(name)) outgoing.set(name, upstream.headers.get(name)!);
    for (const cookie of upstream.headers.getSetCookie()) outgoing.append("Set-Cookie", cookie);
    return new Response(upstream.body, { status: upstream.status, headers: outgoing });
  } catch {
    return unavailable();
  }
}
