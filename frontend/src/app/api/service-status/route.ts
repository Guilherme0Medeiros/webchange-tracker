import { proxyRequest } from "@/lib/server-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export function GET(request: Request) { return proxyRequest(request, [], true); }
