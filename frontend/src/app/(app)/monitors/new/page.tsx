import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { MonitorForm } from "@/components/monitor-form";

export default function NewMonitorPage() {
  return <><Link href="/dashboard" className="back-link"><ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />Voltar ao painel</Link><PageHeader eyebrow="Novo ponto de observação" title="Novo monitoramento" description="Escolha uma página. Defina o foco. Deixe as mudanças chegarem até você." /><MonitorForm /></>;
}
