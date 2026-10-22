import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, description, actions }: {
  eyebrow: string; title: string; description: string; actions?: ReactNode;
}) {
  return <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
    <div className="min-w-0"><p className="eyebrow mb-3 flex items-center gap-2"><span aria-hidden="true" className="h-1 w-1 bg-signal" />{eyebrow}</p>
      <h1 className="page-title">{title}</h1><p className="mt-3 max-w-2xl text-[13px] leading-6 text-muted">{description}</p>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>;
}
