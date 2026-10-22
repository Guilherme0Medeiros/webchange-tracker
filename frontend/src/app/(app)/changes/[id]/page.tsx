"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ErrorState, Loading } from "@/components/feedback";
import { PageHeader } from "@/components/page-header";
import { ChangeComparison } from "@/components/change-comparison";
import { userError, get, type ChangeDetail } from "@/lib/api";

export default function ChangePage() {
  const { id } = useParams<{ id: string }>();
  const [change, setChange] = useState<ChangeDetail | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setChange(null); setError("");
    get<ChangeDetail>(`/changes/${id}`).then(value => { if (live) setChange(value); }).catch(cause => { if (live) setError(userError(cause, "Não foi possível carregar a comparação.")); });
    return () => { live = false; };
  }, [id]);
  return <>{change && <Link href={`/monitors/${change.monitorId}`} className="back-link"><ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />Voltar ao monitoramento</Link>}
    <PageHeader eyebrow="Análise de conteúdo / antes e depois" title="Comparar versões" description="O que saiu. O que entrou. Uma mudança, em perspectiva." />
    {error ? <ErrorState message={error} /> : !change ? <Loading /> : <ChangeComparison change={change} />}
  </>;
}
