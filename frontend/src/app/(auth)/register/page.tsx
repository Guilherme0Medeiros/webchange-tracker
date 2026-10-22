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

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!email.trim()) { setError("Informe seu e-mail."); return; }
    if (!password) { setError("Informe uma senha."); return; }
    if (!repeatPassword) { setError("Repita a senha."); return; }
    if (password !== repeatPassword) { setError("As senhas não coincidem."); return; }

    setBusy(true);
    try {
      await mutate<User>("/auth/register", "POST", { email, password });
      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setError(userError(cause, "Não foi possível criar a conta."));
    } finally {
      setBusy(false);
    }
  }

  return <main className="instrument-grid flex min-h-screen items-center justify-center px-4 py-12">
    <div className="w-full max-w-md">
      <div className="mb-8 flex justify-center"><Brand /></div>
      <Card className="p-7 sm:p-9">
        <p className="eyebrow mb-3">Um novo olhar sobre a web</p><h1 className="page-title">Criar conta</h1>
        <p className="mt-2 text-sm text-muted">Comece a monitorar até três páginas públicas.</p>
        <form className="mt-7 space-y-5" onSubmit={submit} noValidate>
          <label className="block text-sm font-medium">E-mail
            <Input className="mt-2" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} />
          </label>
          <PasswordField id="password" label="Senha" value={password} onChange={event => setPassword(event.target.value)}
            autoComplete="new-password" describedBy="password-requirements" />
          <PasswordField id="repeat-password" label="Repetir senha" value={repeatPassword}
            onChange={event => setRepeatPassword(event.target.value)} autoComplete="new-password"
            visibilityLabel="confirmação de senha" />
          <div id="password-requirements" className="rounded-lg border border-border bg-elevated p-3 text-sm text-foreground">
            <p className="font-medium">Sua senha precisa ter:</p>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              <li>Pelo menos 8 caracteres</li>
              <li>Uma letra maiúscula e uma minúscula</li>
              <li>Um número</li>
              <li>Um símbolo, como ! ou #</li>
            </ul>
          </div>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button className="w-full" disabled={busy}>{busy ? "Criando..." : "Criar conta"}</Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted">Já tem conta? <Link className="font-medium text-foreground underline" href="/login">Entre</Link></p>
      </Card>
    </div>
  </main>;
}
