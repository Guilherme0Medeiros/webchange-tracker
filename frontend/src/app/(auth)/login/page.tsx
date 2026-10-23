"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Brand } from "@/components/brand";
import { userError, mutate, type User } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordField } from "@/components/password-field";
import { ArrowUpRight } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [enteringDemo, setEnteringDemo] = useState(false);

  async function explore() {
    setBusy(true); setEnteringDemo(true); setError("");
    try {
      await mutate<User>("/auth/demo", "POST");
      router.replace("/dashboard"); router.refresh();
    } catch (cause) { setError(userError(cause, "Não foi possível iniciar a demonstração.")); }
    finally { setBusy(false); setEnteringDemo(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await mutate<User>("/auth/login", "POST", { email, password });
      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setError(userError(cause, "Não foi possível entrar."));
    } finally {
      setBusy(false);
    }
  }

  return <main className="instrument-grid flex min-h-screen items-center justify-center px-4 py-12">
    <div className="w-full max-w-md">
      <div className="mb-8 flex justify-center"><Brand /></div>
      <Card className="p-7 sm:p-9">
        <p className="eyebrow mb-3">Seu ponto de observação</p><h1 className="page-title">Entrar</h1>
        <p className="mt-2 text-sm text-muted">Acompanhe suas páginas em um só lugar.</p>
        <div className="mt-6 rounded-md border border-border bg-background/50 p-4">
          <p className="eyebrow mb-2">Conheça o Radar</p><p className="mb-4 text-xs leading-6 text-muted">Explore exemplos, teste uma mudança e veja a comparação. Sem cadastro.</p>
          <Button className="w-full" type="button" variant="outline" disabled={busy} onClick={() => void explore()}>{enteringDemo ? "Preparando seu espaço..." : "Explorar demonstração"}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></Button>
        </div>
        <form className="mt-7 space-y-5" onSubmit={submit} noValidate>
          <label className="block text-sm font-medium">E-mail
            <Input className="mt-2" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} />
          </label>
          <PasswordField id="login-password" label="Senha" value={password}
            onChange={event => setPassword(event.target.value)} autoComplete="current-password" />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button className="w-full" disabled={busy}>{busy && !enteringDemo ? "Entrando..." : "Entrar"}</Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted">Ainda não tem conta? <Link className="font-medium text-foreground underline" href="/register">Cadastre-se</Link></p>
      </Card>
    </div>
  </main>;
}
