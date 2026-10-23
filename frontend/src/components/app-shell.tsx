"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bell, ChevronRight, LayoutDashboard, LockKeyhole, LogOut, Plus, Radio } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const navigation = [
  { href: "/dashboard", label: "Painel", icon: LayoutDashboard },
  { href: "/monitors/new", label: "Novo monitoramento", icon: Plus },
  { href: "/notifications", label: "Notificações", icon: Bell },
];

export function AppShell({ email, busy, onLogout, children }: { email: string; busy: boolean; onLogout: () => void; children: ReactNode }) {
  const pathname = usePathname();
  const currentPage = pathname.startsWith("/changes/") ? "Comparar versões"
    : pathname.endsWith("/edit") ? "Editar monitoramento"
      : navigation.find(item => pathname === item.href)?.label ?? "Monitoramento";
  return <div className="min-h-screen">
    <a href="#main-content" className="sr-only left-4 top-4 z-50 rounded bg-primary px-4 py-3 text-background focus:not-sr-only focus:fixed">Pular para o conteúdo</a>
    <aside className="border-b border-border bg-[#131315] md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-[224px] md:flex-col md:border-b-0 md:border-r">
      <div className="flex h-20 items-center justify-between px-5 md:h-24 md:px-6"><Link href="/dashboard" aria-label="WebChange Radar — painel"><Brand compact /></Link><span className="eyebrow hidden sm:inline md:hidden">Observatório digital</span></div>
      <div className="px-3 pb-3 md:px-3 md:pb-0"><p className="eyebrow mb-3 hidden px-3 md:block">Workspace pessoal</p>
        <nav aria-label="Principal" className="grid grid-cols-3 gap-1 md:flex md:flex-col">
          {navigation.map(item => {
            const active = pathname === item.href || (item.href === "/dashboard" && (pathname.startsWith("/changes/") || (pathname.startsWith("/monitors/") && pathname !== "/monitors/new")));
            return <Link key={item.href} href={item.href} data-tour={item.href === "/notifications" ? "notifications" : undefined} aria-label={item.label} aria-current={active ? "page" : undefined}
              className={cn("group relative flex min-h-10 flex-col items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] leading-4 text-muted transition-colors hover:bg-elevated hover:text-foreground md:flex-row md:justify-start md:gap-2 md:px-3 md:text-xs", active && "bg-elevated text-foreground")}>
              {active && <span aria-hidden="true" className="absolute inset-y-3 left-0 w-0.5 bg-signal" />}<item.icon className={cn("h-4 w-4 shrink-0", active && "text-signal")} aria-hidden="true" /><span className="hidden md:inline">{item.label}</span><span className="md:hidden">{item.href === "/monitors/new" ? "Novo monitor" : item.label}</span>
            </Link>;
          })}
        </nav>
      </div>
      <div className="mx-6 mt-9 hidden border-t border-border pt-5 md:block"><p className="eyebrow">Seu observatório</p><p className="mt-3 text-xs leading-6 text-muted">Páginas em movimento.<br />Mudanças em perspectiva.</p><div className="instrument-grid mt-5 h-16 opacity-50" aria-hidden="true" /></div>
      <div className="mt-auto hidden p-4 md:block"><div className="flex items-center gap-3 rounded-md border border-border p-3"><div className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-control font-mono text-xs" aria-hidden="true">{email.slice(0, 1).toUpperCase()}</div><div className="min-w-0"><p className="text-[11px] font-medium">Conta pessoal</p><p className="mt-1 truncate text-[10px] text-muted" title={email}>{email}</p></div></div></div>
    </aside>
    <div className="flex min-h-screen min-w-0 flex-col md:pl-[224px]">
      <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur sm:px-8 lg:px-10">
        <div className="flex min-w-0 items-center gap-2 text-[11px]"><Radio className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" /><span className="hidden text-muted sm:inline">Workspace</span><ChevronRight className="hidden h-3 w-3 text-muted sm:block" aria-hidden="true" /><span className="truncate">{currentPage}</span></div>
        <div className="flex shrink-0 items-center gap-4"><span className="hidden items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-muted lg:flex"><LockKeyhole className="h-3 w-3" aria-hidden="true" />Área privada</span><span className="hidden h-4 w-px bg-border lg:block" aria-hidden="true" /><Button variant="ghost" size="sm" onClick={onLogout} disabled={busy}><LogOut className="h-3.5 w-3.5" aria-hidden="true" />{busy ? "Saindo..." : "Sair"}</Button></div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1480px] flex-1 p-4 pb-12 outline-none sm:p-8 sm:pb-14 lg:p-10 lg:pb-16">{children}</main>
      <footer className="mx-4 flex items-center justify-between gap-3 border-t border-border py-4 font-mono text-[9px] uppercase tracking-[.12em] text-muted sm:mx-8 lg:mx-10"><span className="flex items-center gap-2"><span className="h-1 w-1 bg-signal" aria-hidden="true" />WebChange Radar</span><span className="flex items-center gap-1.5">Observe. Compare.<ArrowUpRight className="h-3 w-3" aria-hidden="true" /></span></footer>
    </div>
  </div>;
}
