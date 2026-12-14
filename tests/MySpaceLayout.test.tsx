import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MySpaceLayout from "../src/pages/my-space/MySpaceLayout";
import { fintechGet } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import { useModerationStore } from "../src/store/useModerationStore";

// Només el botó «Panel de moderación» consulta l'API (per a l'indicador d'activitats pendents).
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: false };
const promoter = { ...investor, id: 2, email: "promotora@example.com", is_promoter: true };

// «Notificaciones» (US05.3) és per a tots els comptes; «Mis oportunidades» continua al final.
const INVESTOR_TABS = ["Mis datos", "Mi saldo", "Mis inversiones", "Oportunidades guardadas", "Notificaciones"];
const PROMOTER_TABS = [...INVESTOR_TABS, "Mis oportunidades"];

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

// Layout real amb seccions simulades: aquí només es prova la barra i la navegació.
function renderMySpace(path = "/my-data") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<MySpaceLayout />}>
          <Route path="/my-data" element={<h2>Sección simulada: datos</h2>} />
          <Route path="/my-balance" element={<h2>Sección simulada: saldo</h2>} />
          <Route path="/my-investments" element={<h2>Sección simulada: inversiones</h2>} />
          <Route path="/saved-opportunities" element={<h2>Sección simulada: guardadas</h2>} />
          <Route path="/notifications" element={<h2>Sección simulada: notificaciones</h2>} />
          <Route path="/notifications/:id" element={<h2>Sección simulada: detalle de notificación</h2>} />
          <Route path="/my-opportunities" element={<h2>Sección simulada: oportunidades</h2>} />
        </Route>
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );
}

const tabBar = () => within(screen.getByRole("navigation", { name: "Secciones de Mi espacio" }));
const tabNames = () => tabBar().getAllByRole("link").map((link) => link.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  useModerationStore.setState(useModerationStore.getInitialState(), true);
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useAuthStore.setState({ active_account: investor, sessionChecked: true });
});

describe("Mi espacio: títol (US01.10 c1)", () => {
  it.each(["/my-data", "/my-balance", "/my-investments", "/saved-opportunities", "/notifications", "/notifications/31"])("a %s mostra el títol «Mi espacio» i el subtítol sobre la secció", (path) => {
    renderMySpace(path);

    expect(screen.getByRole("heading", { level: 1, name: "Mi espacio" })).toBeInTheDocument();
    expect(screen.getByText("Consulta y gestiona tu información y actividad en la plataforma.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Sección simulada/ })).toBeInTheDocument();
  });
});

describe("Mi espacio: barra de seccions (US01.10 c2)", () => {
  it.each([
    ["Mis datos", "/my-data"],
    ["Mi saldo", "/my-balance"],
    ["Mis inversiones", "/my-investments"],
    ["Oportunidades guardadas", "/saved-opportunities"],
    ["Notificaciones", "/notifications"],
  ])("la pestanya «%s» apunta a %s", (name, href) => {
    renderMySpace();

    expect(tabBar().getByRole("link", { name })).toHaveAttribute("href", href);
  });

  it.each([
    ["/my-data", "Mis datos"],
    ["/my-balance", "Mi saldo"],
    ["/my-investments", "Mis inversiones"],
    ["/saved-opportunities", "Oportunidades guardadas"],
    ["/notifications", "Notificaciones"],
    // El detall d'una notificació manté seleccionada la pestanya de la llista (US05.3).
    ["/notifications/31", "Notificaciones"],
  ])("a %s només «%s» és activa i porta el subratllat groc", (path, label) => {
    renderMySpace(path);
    const active = tabBar().getByRole("link", { name: label });

    expect(active).toHaveAttribute("aria-current", "page");
    expect(active).toHaveClass("border-warning");
    for (const link of tabBar().getAllByRole("link")) {
      if (link === active) continue;
      expect(link).not.toHaveAttribute("aria-current");
      expect(link).not.toHaveClass("border-warning");
    }
  });

  it("en seleccionar cada pestanya obre la secció i la barra continua visible", async () => {
    const user = userEvent.setup();
    renderMySpace("/my-data");

    for (const [tab, path, section] of [
      ["Mi saldo", "/my-balance", "Sección simulada: saldo"],
      ["Mis inversiones", "/my-investments", "Sección simulada: inversiones"],
      ["Oportunidades guardadas", "/saved-opportunities", "Sección simulada: guardadas"],
      ["Notificaciones", "/notifications", "Sección simulada: notificaciones"],
      ["Mis datos", "/my-data", "Sección simulada: datos"],
    ]) {
      await user.click(tabBar().getByRole("link", { name: tab }));

      expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(new RegExp(`^${path}$`));
      expect(screen.getByRole("heading", { name: section })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Mi espacio" })).toBeInTheDocument();
      expect(tabNames()).toEqual(INVESTOR_TABS);
      expect(tabBar().getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    }
  });
});

describe("Mi espacio: pestanya «Mis oportunidades» (US01.10 c4 i c5)", () => {
  it("un compte sense entitat promotora no la veu", () => {
    renderMySpace();

    expect(tabNames()).toEqual(INVESTOR_TABS);
    expect(tabBar().queryByRole("link", { name: "Mis oportunidades" })).not.toBeInTheDocument();
  });

  it("l'entitat promotora la veu al final de la barra i hi accedeix", async () => {
    useAuthStore.setState({ active_account: promoter });
    const user = userEvent.setup();
    renderMySpace();

    expect(tabNames()).toEqual(PROMOTER_TABS);
    await user.click(tabBar().getByRole("link", { name: "Mis oportunidades" }));

    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-opportunities$/);
    expect(screen.getByRole("heading", { name: "Sección simulada: oportunidades" })).toBeInTheDocument();
    expect(tabBar().getByRole("link", { name: "Mis oportunidades" })).toHaveAttribute("aria-current", "page");
    expect(tabBar().getByRole("link", { name: "Mis oportunidades" })).toHaveClass("border-warning");
  });

  it("la barra segueix el compte actiu: en canviar a un compte sense entitat desapareix", () => {
    useAuthStore.setState({ active_account: promoter });
    renderMySpace();
    expect(tabNames()).toEqual(PROMOTER_TABS);

    act(() => useAuthStore.setState({ active_account: investor }));
    expect(tabNames()).toEqual(INVESTOR_TABS);
  });
});

describe("Mi espacio: accés al panell de moderació (US07.0)", () => {
  const moderator = { ...investor, id: 3, email: "moderador@example.com", is_moderator: true };
  const panelButton = () => screen.queryByRole("link", { name: /Panel de moderación/ });
  // Resposta de /moderation/summary, d'on surt l'indicador.
  const summary = (counts = {}) => ({
    pending_review_count: 0, pending_acquisitions_count: 0, failed_campaigns_count: 0, activities: [], ...counts,
  });

  it("el moderador veu «Panel de moderación», fora de la barra de seccions, i porta al panell", async () => {
    vi.mocked(fintechGet).mockResolvedValue(summary());
    useAuthStore.setState({ active_account: moderator });
    renderMySpace();

    expect(panelButton()).toHaveAttribute("href", "/moderation");
    expect(tabBar().queryByRole("link", { name: /Panel de moderación/ })).not.toBeInTheDocument();
  });

  it.each([
    ["una revisió", { pending_review_count: 1 }],
    ["una adquisició", { pending_acquisitions_count: 1 }],
  ])("amb %s pendent, el botó mostra l'indicador", async (_, counts) => {
    vi.mocked(fintechGet).mockResolvedValue(summary(counts));
    useAuthStore.setState({ active_account: moderator });
    renderMySpace();

    expect(await screen.findByRole("link", { name: "Panel de moderación (hay actividades pendientes)" })).toBeInTheDocument();
    expect(screen.getByTestId("moderation-indicator")).toBeInTheDocument();
    expect(fintechGet).toHaveBeenCalledWith("/moderation/summary", expect.anything());
  });

  it.each([
    ["sense activitats pendents", summary()],
    // La secció està oculta: el panell no les mostra.
    ["amb només campanyes fallides", summary({
      failed_campaigns_count: 1,
      activities: [{ opportunity_id: 44, title: "Expansión de BioPack", opportunity_type: "equity", activity_type: "failed_campaign" }],
    })],
  ])("%s, el botó no mostra l'indicador", async (_, response) => {
    // Parteix d'un indicador encès: només la resposta el pot apagar.
    useModerationStore.setState({ hasPending: true });
    vi.mocked(fintechGet).mockResolvedValue(response);
    useAuthStore.setState({ active_account: moderator });
    renderMySpace();

    await vi.waitFor(() => expect(screen.queryByTestId("moderation-indicator")).not.toBeInTheDocument());
    expect(panelButton()).toHaveAccessibleName("Panel de moderación");
    expect(fintechGet).toHaveBeenCalledWith("/moderation/summary", expect.anything());
  });

  it("si no es pot saber si n'hi ha, el botó es mostra sense indicador", async () => {
    vi.mocked(fintechGet).mockRejectedValue(new Error("network"));
    useAuthStore.setState({ active_account: moderator });
    renderMySpace();

    await vi.waitFor(() => expect(fintechGet).toHaveBeenCalled());
    expect(panelButton()).toHaveAccessibleName("Panel de moderación");
  });

  it.each([
    ["inversor", investor],
    ["entitat promotora", promoter],
  ])("un compte %s sense permisos de moderació no veu el botó ni consulta res", (_, account) => {
    useAuthStore.setState({ active_account: account });
    renderMySpace();

    expect(panelButton()).not.toBeInTheDocument();
    expect(fintechGet).not.toHaveBeenCalled();
  });
});

describe("Mi espacio: pestanya «Notificaciones» (US05.3 c1)", () => {
  it.each([
    ["sense entitat promotora", investor, INVESTOR_TABS],
    ["amb entitat promotora", promoter, PROMOTER_TABS],
  ])("un compte %s la veu just després d'«Oportunidades guardadas»", (_case, account, tabs) => {
    useAuthStore.setState({ active_account: account });
    renderMySpace();

    expect(tabNames()).toEqual(tabs);
    expect(tabNames().indexOf("Notificaciones")).toBe(tabNames().indexOf("Oportunidades guardadas") + 1);
  });
});
