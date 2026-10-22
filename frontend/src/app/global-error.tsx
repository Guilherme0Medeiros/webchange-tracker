"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { console.error("Application rendering failed", error); }, [error]);
  return <html lang="pt-BR"><body style={{ margin: 0, minHeight: "100vh", background: "#161618", color: "#edede8", colorScheme: "dark" }}>
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20vh 24px 48px", textAlign: "center", fontFamily: '"Segoe UI", sans-serif' }}>
      <h1 style={{ fontSize: 26, letterSpacing: "-.04em", fontWeight: 600 }}>Não foi possível abrir o WebChange Radar</h1>
      <p style={{ color: "#aaaab0", fontSize: 14, lineHeight: 1.7 }}>Tente novamente. Se o problema continuar, volte mais tarde.</p>
      <button onClick={reset} style={{ marginTop: 16, border: "1px solid #edede8", borderRadius: 6, padding: "12px 18px", background: "#edede8", color: "#161618", cursor: "pointer" }}>Tentar novamente</button>
    </main>
  </body></html>;
}
