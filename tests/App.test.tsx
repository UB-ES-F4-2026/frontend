import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import { useAuthStore } from "../src/store/useAuthStore";

beforeEach(() => useAuthStore.setState(useAuthStore.getInitialState(), true));

// Aïllem App de la capçalera i de les pàgines: aquí només es prova l’enrutat.
vi.mock("../src/components/Header", () => ({
  default: () => <header>Capçalera simulada</header>,
}));
vi.mock("../src/pages/home/HomePage", () => ({
  default: () => <h1>Pàgina simulada: inici</h1>,
}));
vi.mock("../src/pages/auth/Register", () => ({
  default: () => <h1>Pàgina simulada: registre</h1>,
}));
vi.mock("../src/pages/auth/Login", () => ({
  default: () => <h1>Pàgina simulada: login</h1>,
}));
vi.mock("../src/pages/test/AppTest", () => ({
  default: () => <h1>Pàgina simulada: connexió</h1>,
}));
vi.mock("../src/pages/opportunities/Opportunities", () => ({
  default: () => <h1>Pàgina simulada: oportunitats</h1>,
}));
vi.mock("../src/pages/wallet/MyWalletPage", () => ({
  default: () => <h1>Pàgina simulada: saldo</h1>,
}));
vi.mock("../src/pages/investments/MyInvestmentsPage", () => ({
  default: () => <h1>Pàgina simulada: inversions</h1>,
}));
vi.mock("../src/pages/my-data/MyDataPage", () => ({
  default: () => <h1>Pàgina simulada: mis datos</h1>,
}));
vi.mock("../src/pages/moderation/ModerationPanelPage", () => ({
  default: () => <h1>Pàgina simulada: panell de moderació</h1>,
}));
vi.mock("../src/pages/moderation/PendingReviewsPage", () => ({
  default: () => <h1>Pàgina simulada: pendents de revisió</h1>,
}));
vi.mock("../src/pages/saved-opportunities/SavedOpportunitiesPage", () => ({
  default: () => <h1>Pàgina simulada: guardades</h1>,
}));
vi.mock("../src/pages/notifications/NotificationsPage", () => ({
  default: () => <h1>Pàgina simulada: notificacions</h1>,
}));
vi.mock("../src/pages/wallet/WalletDepositPage", () => ({
  default: () => <h1>Pàgina simulada: ingrés</h1>,
}));
vi.mock("../src/pages/wallet/WalletWithdrawalPage", () => ({
  default: () => <h1>Pàgina simulada: retirada</h1>,
}));

vi.mock("../src/pages/my-opportunities/MyOpportunitiesPage", () => ({
  default: () => <h1>Pàgina simulada: mis oportunidades</h1>,
}));
vi.mock("../src/pages/my-opportunities/create/CreateOpportunityPage", () => ({
  default: ({ type }: { type: string }) => <h1>Pàgina simulada: crear {type}</h1>,
}));
vi.mock("../src/pages/my-opportunities/edit/EditOpportunityPage", () => ({
  default: () => <h1>Pàgina simulada: editar</h1>,
}));

vi.mock("../src/pages/legal/TermsOfUse", () => ({
  default: () => <h1>Pàgina simulada: condicions</h1>,
}));
vi.mock("../src/pages/legal/PrivacyPolicy", () => ({
  default: () => <h1>Pàgina simulada: privacitat</h1>,
}));

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

function renderApp(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <CurrentPath />
    </MemoryRouter>,
  );
}

describe("enrutat d'App", () => {
  it.each([
    ["/", "Pàgina simulada: inici"],
    ["/register", "Pàgina simulada: registre"],
    ["/login", "Pàgina simulada: login"],
    ["/opportunities", "Pàgina simulada: oportunitats"],
    ["/legal/condiciones-de-uso", "Pàgina simulada: condicions"],
    ["/legal/politica-de-privacidad", "Pàgina simulada: privacitat"],
    ["/test", "Pàgina simulada: connexió"],
  ])("mostra la pàgina corresponent a %s dins de main", (path, heading) => {
    renderApp(path);

    expect(within(screen.getByRole("main")).getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(new RegExp(`^${path}$`));
  });

  it("mostra la capçalera fora de main, sigui quina sigui la ruta", () => {
    renderApp("/login");

    expect(screen.getByText("Capçalera simulada")).toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByText("Capçalera simulada")).not.toBeInTheDocument();
  });

  it.each(["/ruta-inexistent", "/oportunidades"])("redirigeix %s a l’inici", async (path) => {
    renderApp(path);

    expect(await screen.findByRole("heading", { name: "Pàgina simulada: inici" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/$/);
  });
});

describe("rutes de visitant amb sessió activa", () => {
  const account = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z" };

  it.each(["/login", "/register"])("redirigeix %s a l’inici si ja hi ha sessió", async (path) => {
    useAuthStore.setState({ active_account: account });
    renderApp(path);
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: inici" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/$/);
  });

  it.each(["/login", "/register"])("redirigeix %s quan es recupera la sessió després de carregar", async (path) => {
    renderApp(path);
    act(() => useAuthStore.setState({ active_account: account }));
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: inici" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/$/);
  });
});

describe("ruta privada /my-balance", () => {
  const account = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z" };

  it("mostra «Mi saldo» al client autenticat", () => {
    useAuthStore.setState({ active_account: account, sessionChecked: true });
    renderApp("/my-balance");
    expect(within(screen.getByRole("main")).getByRole("heading", { name: "Pàgina simulada: saldo" })).toBeInTheDocument();
  });

  it("porta el visitant al login sense mostrar la pàgina", async () => {
    useAuthStore.setState({ sessionChecked: true });
    renderApp("/my-balance");
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: login" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/login$/);
  });

  it("en recarregar espera la sessió recuperada en lloc d’expulsar l’usuari", async () => {
    renderApp("/my-balance");
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-balance$/);
    expect(screen.queryByRole("heading", { name: "Pàgina simulada: saldo" })).not.toBeInTheDocument();
    act(() => useAuthStore.setState({ active_account: account, sessionChecked: true }));
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: saldo" })).toBeInTheDocument();
  });
});

describe("ruta privada /my-balance/deposit (US04.2, criteri 6)", () => {
  const account = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z" };

  it("mostra «Ingresar fondos» al client autenticat", () => {
    useAuthStore.setState({ active_account: account, sessionChecked: true });
    renderApp("/my-balance/deposit");
    expect(within(screen.getByRole("main")).getByRole("heading", { name: "Pàgina simulada: ingrés" })).toBeInTheDocument();
  });

  it("porta el visitant al login sense mostrar la pàgina", async () => {
    useAuthStore.setState({ sessionChecked: true });
    renderApp("/my-balance/deposit");
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: login" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/login$/);
    expect(screen.queryByRole("heading", { name: "Pàgina simulada: ingrés" })).not.toBeInTheDocument();
  });

  it("en recarregar espera la sessió recuperada en lloc d’expulsar l’usuari", async () => {
    renderApp("/my-balance/deposit");
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-balance\/deposit$/);
    expect(screen.queryByRole("heading", { name: "Pàgina simulada: ingrés" })).not.toBeInTheDocument();
    act(() => useAuthStore.setState({ active_account: account, sessionChecked: true }));
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: ingrés" })).toBeInTheDocument();
  });
});

describe("ruta privada /my-balance/withdraw (US04.3, criteri 8)", () => {
  const account = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z" };

  it("mostra «Retirar fondos» al client autenticat", () => {
    useAuthStore.setState({ active_account: account, sessionChecked: true });
    renderApp("/my-balance/withdraw");
    expect(within(screen.getByRole("main")).getByRole("heading", { name: "Pàgina simulada: retirada" })).toBeInTheDocument();
  });

  it("porta el visitant al login sense mostrar la pàgina", async () => {
    useAuthStore.setState({ sessionChecked: true });
    renderApp("/my-balance/withdraw");
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: login" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/login$/);
    expect(screen.queryByRole("heading", { name: "Pàgina simulada: retirada" })).not.toBeInTheDocument();
  });

  it("en recarregar espera la sessió recuperada en lloc d’expulsar l’usuari", async () => {
    renderApp("/my-balance/withdraw");
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-balance\/withdraw$/);
    expect(screen.queryByRole("heading", { name: "Pàgina simulada: retirada" })).not.toBeInTheDocument();
    act(() => useAuthStore.setState({ active_account: account, sessionChecked: true }));
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: retirada" })).toBeInTheDocument();
  });
});

describe("ruta privada /my-investments (US05.1)", () => {
  const account = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z" };

  it("mostra «Mis inversiones» al client autenticat, tingui o no entitat promotora", () => {
    useAuthStore.setState({ active_account: account, sessionChecked: true });
    renderApp("/my-investments");
    expect(within(screen.getByRole("main")).getByRole("heading", { name: "Pàgina simulada: inversions" })).toBeInTheDocument();
  });

  it("porta el visitant al login sense mostrar la pàgina", async () => {
    useAuthStore.setState({ sessionChecked: true });
    renderApp("/my-investments");
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: login" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/login$/);
    expect(screen.queryByRole("heading", { name: "Pàgina simulada: inversions" })).not.toBeInTheDocument();
  });
});

describe("«Mi espacio» (US01.10)", () => {
  const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: false };
  const promoter = { ...investor, id: 2, email: "promotora@example.com", is_promoter: true };
  const tabBar = () => screen.queryByRole("navigation", { name: "Secciones de Mi espacio" });

  it.each([
    ["/my-data", "Pàgina simulada: mis datos"],
    ["/my-balance", "Pàgina simulada: saldo"],
    ["/my-investments", "Pàgina simulada: inversions"],
    ["/saved-opportunities", "Pàgina simulada: guardades"],
    ["/notifications", "Pàgina simulada: notificacions"],
    ["/notifications/31", "Pàgina simulada: notificacions"],
    ["/my-opportunities", "Pàgina simulada: mis oportunidades"],
    ["/my-opportunities/31/edit", "Pàgina simulada: editar"],
  ])("a %s mostra el títol i la barra de pestanyes sobre la secció, dins de main", (path, heading) => {
    useAuthStore.setState({ active_account: promoter, sessionChecked: true });
    renderApp(path);

    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1, name: "Mi espacio" })).toBeInTheDocument();
    expect(main.getByRole("navigation", { name: "Secciones de Mi espacio" })).toBeInTheDocument();
    expect(main.getByRole("heading", { name: heading })).toBeInTheDocument();
  });

  it.each([
    ["/my-balance/deposit", "Pàgina simulada: ingrés"],
    ["/my-balance/withdraw", "Pàgina simulada: retirada"],
    ["/my-opportunities/new/real-estate", "Pàgina simulada: crear real_estate"],
  ])("el flux %s queda fora de la barra", (path, heading) => {
    useAuthStore.setState({ active_account: promoter, sessionChecked: true });
    renderApp(path);

    expect(within(screen.getByRole("main")).getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(tabBar()).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mi espacio" })).not.toBeInTheDocument();
  });

  it("l'edició d'una oportunitat (US06.2) manté seleccionada «Mis oportunidades»", () => {
    useAuthStore.setState({ active_account: promoter, sessionChecked: true });
    renderApp("/my-opportunities/31/edit");

    expect(within(tabBar()!).getByRole("link", { name: "Mis oportunidades" })).toHaveAttribute("aria-current", "page");
  });

  it("un compte sense entitat promotora que obre /my-opportunities veu la barra sense la pestanya i l'avís", () => {
    useAuthStore.setState({ active_account: investor, sessionChecked: true });
    renderApp("/my-opportunities");

    expect(within(tabBar()!).queryByRole("link", { name: "Mis oportunidades" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sección solo para entidades promotoras" })).toBeInTheDocument();
  });

  it.each([
    "/my-data", "/my-balance", "/my-investments", "/saved-opportunities", "/notifications", "/notifications/31",
    "/my-opportunities",
  ])(
    "porta el visitant que obre %s al login sense mostrar res de «Mi espacio»",
    async (path) => {
      useAuthStore.setState({ sessionChecked: true });
      renderApp(path);

      expect(await screen.findByRole("heading", { name: "Pàgina simulada: login" })).toBeInTheDocument();
      expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/login$/);
      expect(screen.queryByRole("heading", { name: "Mi espacio" })).not.toBeInTheDocument();
      expect(tabBar()).not.toBeInTheDocument();
    },
  );

  it("en recarregar una secció espera la sessió recuperada sense mostrar ni el títol ni la barra", async () => {
    renderApp("/my-investments");
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-investments$/);
    expect(screen.queryByRole("heading", { name: "Mi espacio" })).not.toBeInTheDocument();
    expect(tabBar()).not.toBeInTheDocument();

    act(() => useAuthStore.setState({ active_account: investor, sessionChecked: true }));
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: inversions" })).toBeInTheDocument();
    expect(tabBar()).toBeInTheDocument();
  });
});

describe("rutes de l'entitat promotora (US06.1)", () => {
  const promoter = { id: 2, email: "promotora@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: true };
  const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: false };

  it.each([
    ["/my-opportunities", "Pàgina simulada: mis oportunidades"],
    ["/my-opportunities/new/real-estate", "Pàgina simulada: crear real_estate"],
    ["/my-opportunities/new/equity", "Pàgina simulada: crear equity"],
    ["/my-opportunities/31/edit", "Pàgina simulada: editar"],
  ])("mostra %s a l'entitat promotora", (path, heading) => {
    useAuthStore.setState({ active_account: promoter, sessionChecked: true });
    renderApp(path);
    expect(within(screen.getByRole("main")).getByRole("heading", { name: heading })).toBeInTheDocument();
  });

  it.each(["/my-opportunities", "/my-opportunities/new/real-estate", "/my-opportunities/new/equity", "/my-opportunities/31/edit"])(
    "a un compte sense entitat promotora que obre %s li mostra l'avís amb «Volver al inicio» (US05.2)",
    async (path) => {
      const user = userEvent.setup();
      useAuthStore.setState({ active_account: investor, sessionChecked: true });
      renderApp(path);

      const main = within(screen.getByRole("main"));
      expect(main.getByRole("heading", { name: "Sección solo para entidades promotoras" })).toBeInTheDocument();
      expect(main.queryByRole("heading", { name: /Pàgina simulada: (mis oportunidades|crear|editar)/ })).not.toBeInTheDocument();
      expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(new RegExp(`^${path}$`));

      await user.click(main.getByRole("link", { name: "Volver al inicio" }));
      expect(await screen.findByRole("heading", { name: "Pàgina simulada: inici" })).toBeInTheDocument();
      expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/$/);
    },
  );

  it.each(["/my-opportunities", "/my-opportunities/new/real-estate", "/my-opportunities/31/edit"])("porta el visitant que obre %s al login", async (path) => {
    useAuthStore.setState({ sessionChecked: true });
    renderApp(path);
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: login" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/login$/);
  });
});

describe("ruta del panell de moderació (US07.0)", () => {
  const moderator = { id: 3, email: "moderador@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: true };
  const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: false };

  it("el moderador veu el panell, fora de la barra de «Mi espacio»", () => {
    useAuthStore.setState({ active_account: moderator, sessionChecked: true });
    renderApp("/moderation");
    expect(within(screen.getByRole("main")).getByRole("heading", { name: "Pàgina simulada: panell de moderació" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Secciones de Mi espacio" })).not.toBeInTheDocument();
  });

  it("un compte que no és moderador veu que no té permisos", () => {
    useAuthStore.setState({ active_account: investor, sessionChecked: true });
    renderApp("/moderation");
    expect(screen.getByRole("heading", { name: "No tienes permisos para acceder a esta sección." })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Pàgina simulada: panell de moderació" })).not.toBeInTheDocument();
  });

  it("porta el visitant al login", async () => {
    useAuthStore.setState({ sessionChecked: true });
    renderApp("/moderation");
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: login" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/login$/);
  });
});

describe("ruta de «Pendientes de revisión» (US07.1)", () => {
  const moderator = { id: 3, email: "moderador@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: true };
  const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: false };

  it("el moderador veu la llista", () => {
    useAuthStore.setState({ active_account: moderator, sessionChecked: true });
    renderApp("/moderation/reviews");
    expect(screen.getByRole("heading", { name: "Pàgina simulada: pendents de revisió" })).toBeInTheDocument();
  });

  it("un compte que no és moderador torna a l'inici sense cap missatge de permisos", async () => {
    useAuthStore.setState({ active_account: investor, sessionChecked: true });
    renderApp("/moderation/reviews");
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: inici" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/$/);
    expect(screen.queryByText(/permisos/)).not.toBeInTheDocument();
  });

  it("porta el visitant al login", async () => {
    useAuthStore.setState({ sessionChecked: true });
    renderApp("/moderation/reviews");
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: login" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/login$/);
  });
});

describe("«Campañas fallidas» està oculta", () => {
  it("la seva ruta no existeix: el moderador torna a l'inici", async () => {
    const moderator = { id: 3, email: "moderador@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: true };
    useAuthStore.setState({ active_account: moderator, sessionChecked: true });
    renderApp("/moderation/failed-campaigns");
    expect(await screen.findByRole("heading", { name: "Pàgina simulada: inici" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/$/);
  });
});
