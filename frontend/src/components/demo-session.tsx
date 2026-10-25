"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleHelp, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { User } from "@/lib/api";

const DemoContext = createContext({ isDemo: false, tutorialOpen: false,
  startTutorial: () => {}, finishTutorial: () => {} });
const AccountContext = createContext<User | null>(null);
export const useAccount = () => useContext(AccountContext);
export const useDemoSession = () => useContext(DemoContext);

export function DemoSession({ user, children }: { user: User; children: ReactNode }) {
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (!user.isDemo) return;
    try { setTutorialOpen(sessionStorage.getItem(`radar-tour:${user.id}`) !== "done"); }
    catch { setTutorialOpen(true); }
  }, [user.id, user.isDemo]);
  function finishTutorial() {
    setTutorialOpen(false);
    try { sessionStorage.setItem(`radar-tour:${user.id}`, "done"); } catch { /* Storage is optional. */ }
  }
  function startTutorial() { setTutorialOpen(true); router.push("/dashboard"); }
  return <AccountContext.Provider value={user}><DemoContext.Provider value={{ isDemo: !!user.isDemo, tutorialOpen, startTutorial, finishTutorial }}>
    {user.isDemo && <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-signal/25 bg-signal/[.035] px-4 py-3">
      <div className="flex items-start gap-3"><Eye className="mt-0.5 h-4 w-4 shrink-0 text-signal" aria-hidden="true" /><div><p className="text-xs font-medium">Você está usando a demonstração</p><p className="mt-1 text-[11px] leading-5 text-muted">Experimente com exemplos prontos. Seus testes ficam só nesta sessão, por até 2 horas. Nenhum e-mail será enviado.</p></div></div>
      <div className="flex flex-wrap gap-2"><Button size="sm" variant="ghost" onClick={startTutorial}><CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />Rever tutorial</Button><Button size="sm" variant="outline" asChild><Link href="/register">Criar minha conta</Link></Button></div>
    </div>}
    {children}
  </DemoContext.Provider></AccountContext.Provider>;
}
