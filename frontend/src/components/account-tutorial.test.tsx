import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountTutorial } from "@/components/account-tutorial";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("explains the real account flow, remembers dismissal per user and can reopen", () => {
  const view = render(<AccountTutorial userId="user-one" />);
  expect(screen.getByRole("dialog").textContent).toContain("Escolha a página");
  let text = screen.getByRole("dialog").textContent ?? "";
  for (let i = 0; i < 4; i++) {
    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    text += screen.getByRole("dialog").textContent;
  }
  expect(text).toContain("duas vezes a cada cinco minutos");
  expect(text).toContain("confirmação do seu endereço");
  expect(text).not.toMatch(/simular|laboratório/i);
  fireEvent.click(screen.getByRole("button", { name: "Explorar" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  view.unmount();
  const next = render(<AccountTutorial userId="user-one" />);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Como usar o Radar" }));
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  next.unmount();
  render(<AccountTutorial userId="user-two" />);
  expect(screen.getByRole("dialog")).toBeTruthy();
});
