import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChangeComparison } from "@/components/change-comparison";
import type { ChangeDetail } from "@/lib/api";

const change: ChangeDetail = {
  id: "c1", monitorId: "m1", detectedAt: "2026-10-21T18:00:00Z",
  oldText: "Cabeçalho\nTexto antigo\nRodapé", newText: "Cabeçalho\nTexto atualizado\nMais contexto\nRodapé",
  removed: ["Texto antigo"], added: ["Texto atualizado", "Mais contexto"],
};
afterEach(cleanup);

describe("comparison reader", () => {
  it("separates removed and added content with accessible labels and counts", () => {
    render(<ChangeComparison change={change} />);
    const removed = screen.getByRole("list", { name: "Trechos removidos" });
    const added = screen.getByRole("list", { name: "Trechos adicionados" });
    expect(within(removed).getAllByRole("listitem")).toHaveLength(1);
    expect(within(added).getAllByRole("listitem")).toHaveLength(2);
    expect(within(removed).getByText("Texto antigo")).toBeTruthy();
    expect(within(added).getByText("Texto atualizado")).toBeTruthy();
    expect(screen.getByText("−1")).toBeTruthy();
    expect(screen.getByText("+2")).toBeTruthy();
    expect(screen.getByText("A numeração é local aos trechos exibidos.")).toBeTruthy();
  });
  it("keeps the full snapshots available, including unchanged context", () => {
    const { container } = render(<ChangeComparison change={change} />);
    const details = container.querySelector("details")!;
    expect(details.querySelector("summary")?.textContent).toBe("Ver versões completas");
    const versions = details.querySelectorAll("pre");
    expect(versions[0].textContent).toBe(change.oldText);
    expect(versions[1].textContent).toBe(change.newText);
  });
  it("handles an addition-only change", () => {
    render(<ChangeComparison change={{ ...change, removed: [] }} />);
    expect(screen.getByRole("heading", { name: "Nada removido" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Trechos adicionados" })).toBeTruthy();
  });
  it("handles a removal-only change", () => {
    render(<ChangeComparison change={{ ...change, added: [] }} />);
    expect(screen.getByRole("heading", { name: "Nada adicionado" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Trechos removidos" })).toBeTruthy();
  });
  it("renders monitored HTML as text while preserving whitespace and blank entries", () => {
    const text = '<script>alert("example")</script>';
    const { container } = render(<ChangeComparison change={{ ...change, removed: [text, "", "  texto recuado"] }} />);
    expect(container.querySelector("script")).toBeNull();
    const list = screen.getByRole("list", { name: "Trechos removidos" });
    expect(within(list).getByText(text)).toBeTruthy();
    expect(list.querySelectorAll("code")[2].textContent).toBe("  texto recuado");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
  });
});
