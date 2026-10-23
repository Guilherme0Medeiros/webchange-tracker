"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SWRConfig } from "swr";
import { AppShell } from "@/components/app-shell";
import { DemoSession } from "@/components/demo-session";
import { ErrorState, Loading } from "@/components/feedback";
import { userError, get, mutate, type User } from "@/lib/api";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    get<User>("/auth/me").then(value => { if (live) setUser(value); }).catch(cause => {
      if (!live) return;
      if (cause.status === 401) router.replace("/login");
      else setError(userError(cause, "Não foi possível verificar a sessão."));
    });
    return () => { live = false; };
  }, [router]);
  async function logout() {
    setBusy(true); setError("");
    try { await mutate<void>("/auth/logout", "POST"); router.replace("/login"); router.refresh(); }
    catch (cause) { setError(userError(cause, "Não foi possível sair.")); setBusy(false); }
  }
  if (error && !user) return <main className="mx-auto max-w-lg p-6"><ErrorState message={error} retry={() => window.location.reload()} /></main>;
  if (!user) return <main className="mx-auto max-w-lg p-6"><Loading /></main>;
  return <SWRConfig value={{ provider: () => new Map() }}><AppShell email={user.isDemo ? "Visitante · demonstração" : user.email} busy={busy} onLogout={logout}>
    <DemoSession user={user}>{error && <div className="mb-5"><ErrorState message={error} /></div>}{children}</DemoSession>
  </AppShell></SWRConfig>;
}
