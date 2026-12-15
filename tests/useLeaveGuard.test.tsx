import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLeaveGuard } from "../src/hooks/useLeaveGuard";

// Mentre hi ha canvis sense desar, els enllaços que surten de la pàgina demanen confirmació
// (US06.2). El hook atura el clic abans que React Router navegui i diu on s'anava.
const onLeave = vi.fn<(to: string) => void>();

function Guarded({ active }: { active: boolean }) {
  useLeaveGuard(active, onLeave);
  return (
    <nav aria-label="Enllaços">
      <Link to="/opportunities?type=equity#top">Oportunidades</Link>
      <Link to="/editing">Esta página</Link>
      <Link to="/opportunities" target="_blank">Nueva pestaña</Link>
      <a href="https://example.com/ayuda">Ayuda externa</a>
    </nav>
  );
}

function CurrentPath() {
  return <p aria-label="Ruta actual">{useLocation().pathname}</p>;
}

const tree = (active: boolean) => (
  <MemoryRouter initialEntries={["/editing"]}>
    <Routes>
      <Route path="/editing" element={<Guarded active={active} />} />
      <Route path="/opportunities" element={<h1>Listado</h1>} />
    </Routes>
    <CurrentPath />
  </MemoryRouter>
);

const path = () => screen.getByLabelText("Ruta actual");
const link = (name: string) => screen.getByRole("link", { name });

// L'últim a veure el clic: si hi arriba sense cancel·lar, el navegador seguiria l'enllaç pel
// seu compte (pestanya nova, una altra web). El cancel·la perquè jsdom no intenti navegar.
const followedByBrowser: string[] = [];
const follow = (event: MouseEvent) => {
  const anchor = event.target instanceof Element ? event.target.closest("a") : null;
  if (anchor && !event.defaultPrevented) followedByBrowser.push(anchor.getAttribute("href") ?? "");
  event.preventDefault();
};

beforeEach(() => {
  onLeave.mockReset();
  followedByBrowser.length = 0;
  document.addEventListener("click", follow);
});
afterEach(() => {
  document.removeEventListener("click", follow);
});

describe("useLeaveGuard", () => {
  it("actiu, un enllaç intern que surt de la pàgina no navega i en passa la destinació", async () => {
    render(tree(true));

    await userEvent.click(link("Oportunidades"));

    expect(onLeave).toHaveBeenCalledExactlyOnceWith("/opportunities?type=equity#top");
    expect(path()).toHaveTextContent(/^\/editing$/);
    expect(followedByBrowser).toEqual([]);
  });

  it("inactiu, els enllaços naveguen com sempre", async () => {
    render(tree(false));

    await userEvent.click(link("Oportunidades"));

    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Listado" })).toBeInTheDocument();
  });

  it("en desactivar-se deixa d'aturar els enllaços", async () => {
    const { rerender } = render(tree(true));
    rerender(tree(false));

    await userEvent.click(link("Oportunidades"));

    expect(onLeave).not.toHaveBeenCalled();
    expect(path()).toHaveTextContent(/^\/opportunities$/);
  });

  it("un enllaç a la mateixa pàgina no demana res", async () => {
    render(tree(true));

    await userEvent.click(link("Esta página"));

    expect(onLeave).not.toHaveBeenCalled();
    expect(path()).toHaveTextContent(/^\/editing$/);
  });

  it("obrir en una pestanya nova no surt de la pàgina i no s'atura", () => {
    render(tree(true));

    fireEvent.click(link("Oportunidades"), { ctrlKey: true });
    fireEvent.click(link("Oportunidades"), { metaKey: true });
    fireEvent.click(link("Oportunidades"), { shiftKey: true });
    fireEvent.click(link("Oportunidades"), { button: 1 });
    fireEvent.click(link("Nueva pestaña"));

    expect(onLeave).not.toHaveBeenCalled();
    expect(path()).toHaveTextContent(/^\/editing$/);
    expect(followedByBrowser).toEqual([...Array(4).fill("/opportunities?type=equity#top"), "/opportunities"]);
  });

  it("un enllaç a una altra web no s'atura", async () => {
    render(tree(true));

    await userEvent.click(link("Ayuda externa"));

    expect(onLeave).not.toHaveBeenCalled();
    expect(followedByBrowser).toEqual(["https://example.com/ayuda"]);
  });
});
