import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import { useAuthStore } from "../src/store/useAuthStore";

// Capçalera, rutes i barra de «Mi espacio» reals. Les pàgines se simulen: aquí només es prova on
// porta «Mi espacio» i quines pestanyes ofereix, no el contingut de cada secció.
vi.mock("../src/pages/home/HomePage", () => ({
  default: () => <h1>Pàgina simulada: inici</h1>,
}));
vi.mock("../src/pages/my-data/MyDataPage", () => ({
  default: () => <h2>Sección simulada: mis datos</h2>,
}));

const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: false };
const promoter = { ...investor, id: 2, email: "promotora@example.com", is_promoter: true };

// Ordre de la US01.10 amb «Notificaciones» (US05.3); «Mis oportunidades», només per a l'entitat
// promotora, va al final.
const INVESTOR_TABS = ["Mis datos", "Mi saldo", "Mis inversiones", "Oportunidades guardadas", "Notificaciones"];
const PROMOTER_TABS = [...INVESTOR_TABS, "Mis oportunidades"];

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

beforeEach(() => useAuthStore.setState(useAuthStore.getInitialState(), true));

describe("«Mi espacio» des de la capçalera (US01.10)", () => {
  it.each([
    ["sense entitat promotora", investor, INVESTOR_TABS],
    ["amb entitat promotora", promoter, PROMOTER_TABS],
  ])("un compte %s entra a «Mis datos» i veu les pestanyes en ordre", async (_case, account, tabs) => {
    useAuthStore.setState({ active_account: account, sessionChecked: true });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
        <CurrentPath />
      </MemoryRouter>,
    );
    const header = within(screen.getByRole("navigation", { name: "Navegación principal" }));

    await user.click(header.getByRole("link", { name: "Mi espacio" }));

    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-data$/);
    expect(header.getByRole("link", { name: "Mi espacio" })).toHaveAttribute("aria-current", "page");
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1, name: "Mi espacio" })).toBeInTheDocument();
    expect(main.getByRole("heading", { name: "Sección simulada: mis datos" })).toBeInTheDocument();

    const tabBar = within(main.getByRole("navigation", { name: "Secciones de Mi espacio" }));
    const links = tabBar.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(tabs);
    // «Mis datos» és l'única pestanya activa i porta el subratllat groc.
    const myData = tabBar.getByRole("link", { name: "Mis datos" });
    expect(myData).toHaveAttribute("aria-current", "page");
    expect(myData).toHaveClass("border-warning");
    expect(links.filter((link) => link.hasAttribute("aria-current"))).toEqual([myData]);
  });
});
