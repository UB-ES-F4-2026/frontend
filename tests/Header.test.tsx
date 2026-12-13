import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import Header from "../src/components/Header";
import { useAuthStore } from "../src/store/useAuthStore";

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

function renderHeader(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Header />
      <CurrentPath />
    </MemoryRouter>,
  );
}

beforeEach(() => useAuthStore.setState(useAuthStore.getInitialState(), true));

const navigation = () => within(screen.getByRole("navigation", { name: "Navegación principal" }));

describe("Header", () => {
  it.each([
    ["ES Grupo F4", "/"],
    ["Inicio", "/"],
    ["Oportunidades", "/opportunities"],
    ["Iniciar sesión", "/login"],
    ["Registrarse", "/register"],
  ])("el enllaç «%s» apunta a %s", (name, href) => {
    renderHeader();

    expect(navigation().getByRole("link", { name })).toHaveAttribute("href", href);
  });

  it.each([
    ["/", "Inicio"],
    ["/opportunities", "Oportunidades"],
    ["/login", "Iniciar sesión"],
    ["/register", "Registrarse"],
  ])("a %s només està actiu «%s»", (path, label) => {
    renderHeader(path);
    const active = navigation().getByRole("link", { name: label });

    expect(active).toHaveAttribute("aria-current", "page");
    for (const link of navigation().getAllByRole("link")) {
      if (link !== active) expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("el logo no s’marca mai com a actiu, ni a l’inici", () => {
    renderHeader("/");

    expect(navigation().getByRole("link", { name: "ES Grupo F4" })).not.toHaveAttribute("aria-current");
  });

  it("no marca cap enllaç actiu en una ruta que no és de la navegació", () => {
    renderHeader("/test");

    for (const link of navigation().getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("permet navegar entre les seccions i el logo torna a l’inici", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.click(navigation().getByRole("link", { name: "Registrarse" }));
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/register$/);
    expect(navigation().getByRole("link", { name: "Registrarse" })).toHaveAttribute("aria-current", "page");

    await user.click(navigation().getByRole("link", { name: "Oportunidades" }));
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/opportunities$/);

    await user.click(navigation().getByRole("link", { name: "Iniciar sesión" }));
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/login$/);

    await user.click(navigation().getByRole("link", { name: "ES Grupo F4" }));
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/$/);
    expect(navigation().getByRole("link", { name: "Inicio" })).toHaveAttribute("aria-current", "page");
  });
});
describe("Header: accés a «Mi espacio» (US01.10)", () => {
  const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: false };
  const promoter = { ...investor, id: 2, is_promoter: true };
  const SECTIONS = ["Mis datos", "Mi saldo", "Mis inversiones", "Oportunidades guardadas", "Notificaciones", "Mis oportunidades"];

  it("no l’ofereix als visitants", () => {
    renderHeader();
    expect(navigation().queryByRole("link", { name: "Mi espacio" })).not.toBeInTheDocument();
  });

  it.each([
    ["sense entitat promotora", investor],
    ["amb entitat promotora", promoter],
  ])("a un compte %s li ofereix «Mi espacio», just abans de «Cerrar sesión», i cap secció solta", (_case, account) => {
    renderHeader();
    act(() => useAuthStore.setState({ active_account: account }));

    const link = navigation().getByRole("link", { name: "Mi espacio" });
    // «Mi espacio» s'obre a la seva primera secció, «Mis datos».
    expect(link).toHaveAttribute("href", "/my-data");
    // Fora del bloc ocult en mòbil: ha de ser accessible a qualsevol amplada.
    expect(link.closest(".hidden")).toBeNull();
    expect(link.nextElementSibling).toBe(navigation().getByRole("button", { name: "Cerrar sesión" }));
    for (const name of SECTIONS) {
      expect(navigation().queryByRole("link", { name })).not.toBeInTheDocument();
    }
  });

  it("navega a «Mis datos» i queda actiu", async () => {
    renderHeader();
    act(() => useAuthStore.setState({ active_account: investor }));
    const link = navigation().getByRole("link", { name: "Mi espacio" });
    expect(link).not.toHaveAttribute("aria-current");

    await userEvent.setup().click(link);
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-data$/);
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it.each([
    "/my-data", "/my-balance", "/my-balance/deposit", "/my-balance/withdraw", "/my-investments",
    "/saved-opportunities", "/notifications", "/notifications/31", "/my-opportunities", "/my-opportunities/new/equity",
    "/my-opportunities/31/edit",  ])("a %s només està actiu «Mi espacio»", (path) => {
    useAuthStore.setState({ active_account: promoter });
    renderHeader(path);
    const active = navigation().getByRole("link", { name: "Mi espacio" });

    expect(active).toHaveAttribute("aria-current", "page");
    for (const link of navigation().getAllByRole("link")) {
      if (link !== active) expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it.each(["/", "/opportunities", "/opportunities/equity/1", "/my-balances", "/test"])(
    "a %s no marca «Mi espacio» com a actiu",
    (path) => {
      useAuthStore.setState({ active_account: investor });
      renderHeader(path);

      expect(navigation().getByRole("link", { name: "Mi espacio" })).not.toHaveAttribute("aria-current");
    },
  );
});

describe("Header: el panell de moderació no és a la barra principal (US07.0)", () => {
  it("un moderador no hi veu «Panel de moderación»: l'accés és només a «Mi espacio»", () => {
    renderHeader();
    act(() => useAuthStore.setState({
      active_account: { id: 3, email: "moderador@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: true },
    }));

    expect(navigation().queryByRole("link", { name: /Panel de moderación/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Panel de moderación/)).not.toBeInTheDocument();
  });
});
