import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoSession } from "@/components/demo-session";
import { DemoLab } from "@/components/demo-lab";
import { MonitorForm } from "@/components/monitor-form";
import { mutate, type User } from "@/lib/api";
import Link from "next/link";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/api", async original => ({ ...await original<typeof import("@/lib/api")>(), mutate: vi.fn() }));
vi.mock("@/lib/radar-query", () => ({
  invalidatePaths: vi.fn().mockResolvedValue(undefined),
  useRadarQuery: (path: string) => ({ data: path.includes("email-status")
    ? { available: false, confirmed: false }
    : { items: [{ id: "example", url: "/api/demo/pages/example", isDemoExample: true, status: "active" }] } }),
}));

const guest: User = { id: "guest-test", email: "", isDemo: true };
function Workspace({ user = guest }: { user?: User }) {
  return <DemoSession user={user}><DemoLab /><div data-tour="monitors">Monitoramentos</div><Link href="/monitors/new" data-tour="new-monitor">Novo monitor</Link><Link href="/notifications" data-tour="notifications">Notificações</Link></DemoSession>;
}

beforeEach(() => {
  vi.mocked(mutate).mockReset();
  sessionStorage.clear();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("portfolio demonstration", () => {
  it("guides the guest through the steps, supports skipping and can be reopened", async () => {
    render(<Workspace />);
    expect(screen.getByRole("dialog").textContent).toContain("O que o Radar faz?");
    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(screen.getByRole("dialog").textContent).toContain("1. Simule uma mudança");
    fireEvent.click(screen.getByRole("button", { name: "Passo anterior" }));
    expect(screen.getByRole("dialog").textContent).toContain("O que o Radar faz?");
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sessionStorage.getItem("radar-tour:guest-test")).toBe("done");
    fireEvent.click(screen.getByRole("button", { name: "Rever tutorial" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => {});
  });

  it("requests a controlled change and links to the returned comparison", async () => {
    sessionStorage.setItem("radar-tour:guest-test", "done");
    vi.mocked(mutate).mockResolvedValue({ changeId: "new-change" });
    render(<Workspace />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Simular mudança na página" })); });
    expect(mutate).toHaveBeenCalledWith("/demo/monitors/example/advance", "POST");
    expect(screen.getByRole("status").textContent).toContain("Mudança detectada");
    expect(screen.getByRole("link", { name: "Ver o que mudou" }).getAttribute("href")).toBe("/changes/new-change");
  });

  it("keeps the tutorial dismissed for the same session and hides the demo for normal accounts", () => {
    sessionStorage.setItem("radar-tour:guest-test", "done");
    const workspace = render(<Workspace />);
    expect(screen.queryByRole("dialog")).toBeNull();
    workspace.unmount();
    render(<Workspace user={{ id: "normal", email: "user@example.com" }} />);
    expect(screen.queryByText("Você está usando a demonstração")).toBeNull();
    expect(screen.queryByRole("button", { name: "Simular mudança na página" })).toBeNull();
  });

  it("disables email alerts in the guest form", () => {
    render(<DemoSession user={guest}><MonitorForm /></DemoSession>);
    expect((screen.getByRole("checkbox", { name: "Alertas por e-mail" }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Enviar confirmação" })).toBeNull();
  });
});
