import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/app-shell";

let pathname = "/dashboard";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
beforeEach(() => { pathname = "/dashboard"; });
afterEach(cleanup);

describe("workspace navigation", () => {
  it("exposes the existing destinations and a skip link to the main content", () => {
    render(<AppShell email="user@example.test" busy={false} onLogout={() => {}}>Conteúdo</AppShell>);
    const nav = within(screen.getByRole("navigation", { name: "Principal" }));
    expect(nav.getByRole("link", { name: "Painel" }).getAttribute("href")).toBe("/dashboard");
    expect(nav.getByRole("link", { name: "Novo monitoramento" }).getAttribute("href")).toBe("/monitors/new");
    expect(nav.getByRole("link", { name: "Notificações" }).getAttribute("href")).toBe("/notifications");
    expect(screen.getByRole("link", { name: "Pular para o conteúdo" }).getAttribute("href")).toBe("#main-content");
    expect(screen.getByRole("main").id).toBe("main-content");
  });
  it("identifies the new monitor route without marking the dashboard as current", () => {
    pathname = "/monitors/new";
    render(<AppShell email="user@example.test" busy={false} onLogout={() => {}}>Conteúdo</AppShell>);
    const nav = within(screen.getByRole("navigation", { name: "Principal" }));
    expect(nav.getByRole("link", { name: "Novo monitoramento" }).getAttribute("aria-current")).toBe("page");
    expect(nav.getByRole("link", { name: "Painel" }).getAttribute("aria-current")).toBeNull();
  });
  it.each(["/changes/c1", "/monitors/m1", "/monitors/m1/edit"])("keeps the monitor context active on %s", route => {
    pathname = route;
    render(<AppShell email="user@example.test" busy={false} onLogout={() => {}}>Conteúdo</AppShell>);
    const nav = within(screen.getByRole("navigation", { name: "Principal" }));
    expect(nav.getByRole("link", { name: "Painel" }).getAttribute("aria-current")).toBe("page");
  });
  it("preserves logout and disables repeated requests while busy", () => {
    const logout = vi.fn();
    const view = render(<AppShell email="user@example.test" busy={false} onLogout={logout}>Conteúdo</AppShell>);
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(logout).toHaveBeenCalledTimes(1);
    view.rerender(<AppShell email="user@example.test" busy onLogout={logout}>Conteúdo</AppShell>);
    expect((screen.getByRole("button", { name: "Saindo..." }) as HTMLButtonElement).disabled).toBe(true);
  });
});
