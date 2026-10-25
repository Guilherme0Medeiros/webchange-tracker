import type { Metadata } from "next";
import "./globals.css";
import { ServiceStatus } from "@/components/service-status";

export const metadata: Metadata = { title: "WebChange Radar", description: "Acompanhe alterações em páginas públicas." };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body className="min-h-screen antialiased">{children}<ServiceStatus /></body></html>;
}
