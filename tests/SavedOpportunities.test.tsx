import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MySpaceLayout from "../src/pages/my-space/MySpaceLayout";
import SavedOpportunitiesPage from "../src/pages/saved-opportunities/SavedOpportunitiesPage";
import { ApiError, fintechDel, fintechGet } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import {
  SAVED_OPPORTUNITIES_ERROR,
  useOpportunityStore,
  type FundingStatus,
  type Opportunity,
  type OpportunityType,
} from "../src/store/useOpportunityStore";

// Pàgina, layout i stores reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechDel: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const del = vi.mocked(fintechDel);

const account = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z" };

const opportunity = (overrides: Partial<Opportunity>): Opportunity => ({
  id: 1,
  user_id: 10,
  type: "real_estate",
  title: "Oportunidad",
  description: "Descripción.",
  location: "Girona, Cataluña",
  cover_image_url: null,
  target_amount_cents: 300_000_00,
  committed_cents: 216_000_00,
  deadline: "2099-12-15T22:59:00.000Z",
  date_published: "2026-11-02T09:00:00.000Z",
  date_closed: null,
  created_at: "2026-11-01T09:00:00.000Z",
  updated_at: "2026-11-01T09:00:00.000Z",
  saved: true,
  funding_status: "in_funding",
  ...overrides,
});

// Les oportunitats del mockup.
const GIRONA = opportunity({ id: 7, title: "Piso en Girona" });
const BIOPACK = opportunity({
  id: 44,
  type: "equity",
  title: "Expansión de BioPack",
  location: "Sant Cugat del Vallès, Barcelona",
  target_amount_cents: 500_000_00,
  committed_cents: 500_000_00,
  funding_status: "expired",
});

// Backend simulat: les guardades de l'usuari i la cerca/filtre del catàleg aplicats només a elles.
let server: { saved: Opportunity[] };

type Params = { saved_only?: boolean; name?: string | null; type?: OpportunityType | null };

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/saved-opportunities"]}>
      <Routes>
        <Route element={<MySpaceLayout />}>
          <Route path="/saved-opportunities" element={<SavedOpportunitiesPage />} />
        </Route>
        <Route path="/opportunities" element={<h1>Catálogo</h1>} />
        <Route path="/opportunities/real-estate/:id" element={<h1>Detalle inmobiliario</h1>} />
        <Route path="/opportunities/equity/:id" element={<h1>Detalle empresarial</h1>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const user = () => userEvent.setup({ delay: null });
const bookmark = (title: string) => screen.getByRole("button", { name: `Guardar «${title}»` });
// La targeta sencera: la cel·la de la graella que conté el títol.
const cardOf = (title: string) => screen.getByText(title).closest(".grid > *") as HTMLElement;
const lastParams = () => (get.mock.calls.at(-1)?.[1] as { params: Params }).params;

beforeEach(() => {
  vi.resetAllMocks();
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useAuthStore.setState({ ...useAuthStore.getInitialState(), active_account: account, sessionChecked: true });
  server = { saved: [GIRONA, BIOPACK] };
  get.mockImplementation(async (url: string, options) => {
    if (url !== "/opportunities") throw new Error(`Petició inesperada: ${url}`);
    const { saved_only, name, type } = (options as { params: Params }).params;
    if (!saved_only) throw new Error("Falta saved_only");
    return server.saved.filter(
      (item) => (!type || item.type === type) && (!name || item.title.toLowerCase().includes(name.toLowerCase())),
    );
  });
  del.mockImplementation(async (url: string) => {
    const id = Number(url.split("/")[2]);
    server.saved = server.saved.filter((item) => item.id !== id);
    return undefined;
  });
});

describe("Oportunidades guardadas: pestanya de «Mi espacio»", () => {
  it("mostra el títol i el subtítol, amb la barra de «Mi espacio» visible i la pestanya seleccionada", async () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "Mi espacio" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "Secciones de Mi espacio" })).getByRole("link", { name: "Oportunidades guardadas" }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Oportunidades guardadas" })).toBeInTheDocument();
    expect(screen.getByText("Consulta las oportunidades que has guardado para revisarlas más adelante.")).toBeInTheDocument();
    await screen.findByText("Piso en Girona");
  });

  it("demana només les oportunitats guardades", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(get).toHaveBeenCalledWith("/opportunities", expect.objectContaining({ params: expect.objectContaining({ saved_only: true }) }));
  });
});

describe("Oportunidades guardadas: llista", () => {
  it("mostra les targetes amb el format del catàleg i el marcador ple", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(screen.getByText("2 oportunidades guardadas")).toBeInTheDocument();
    const card = cardOf("Piso en Girona");
    expect(card).toHaveTextContent("Oportunidad Inmobiliaria");
    expect(card).toHaveTextContent("Girona, Cataluña");
    expect(card).toHaveTextContent("216.000 €");
    expect(card).toHaveTextContent("de 300.000 €");
    expect(card).toHaveTextContent("días restantes");
    expect(bookmark("Piso en Girona")).toHaveAttribute("aria-pressed", "true");
    expect(bookmark("Expansión de BioPack")).toHaveAttribute("aria-pressed", "true");
  });

  it.each([
    ["Piso en Girona", "/opportunities/real-estate/7", "Detalle inmobiliario"],
    ["Expansión de BioPack", "/opportunities/equity/44", "Detalle empresarial"],
  ])("prémer la targeta «%s» n'obre la fitxa", async (title, path, heading) => {
    const u = user();
    renderPage();

    await u.click(await screen.findByText(title));

    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(new RegExp(`^${path}$`));
  });

  it.each<[FundingStatus, string]>([
    ["expired", "Plazo finalizado"],
    ["funded", "Financiación completada"],
    ["closed", "Oportunidad cerrada"],
  ])("una oportunitat que ja no admet aportacions (%s) continua a la llista amb l'estat «%s»", async (fundingStatus, label) => {
    server.saved = [opportunity({ id: 9, title: "Nave logística en Reus", funding_status: fundingStatus })];
    renderPage();

    await screen.findByText("Nave logística en Reus");
    const card = cardOf("Nave logística en Reus");
    expect(card).toHaveTextContent(label);
    // No es presenta com a disponible per invertir: sense termini restant.
    expect(card).not.toHaveTextContent("días restantes");
  });
});

describe("Oportunidades guardadas: eliminar de la llista", () => {
  it("prémer el marcador ple la treu de guardades i de la llista", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");

    await u.click(bookmark("Piso en Girona"));

    expect(del).toHaveBeenCalledWith("/opportunities/7/saved");
    expect(screen.queryByText("Piso en Girona")).not.toBeInTheDocument();
    expect(screen.getByText("1 oportunidades guardadas")).toBeInTheDocument();
    expect(screen.getByText("Expansión de BioPack")).toBeInTheDocument();
  });

  it("també es poden treure les que ja no admeten aportacions", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Expansión de BioPack");

    await u.click(bookmark("Expansión de BioPack"));

    expect(del).toHaveBeenCalledWith("/opportunities/44/saved");
    expect(screen.queryByText("Expansión de BioPack")).not.toBeInTheDocument();
  });

  it("en treure l'última, mostra l'estat buit", async () => {
    const u = user();
    server.saved = [GIRONA];
    renderPage();
    await screen.findByText("Piso en Girona");

    await u.click(bookmark("Piso en Girona"));

    expect(screen.getByRole("heading", { name: "Todavía no has guardado ninguna oportunidad" })).toBeInTheDocument();
  });
});

describe("Oportunidades guardadas: cerca i filtres", () => {
  it("reutilitza «Buscar por nombre», el camp, el botó «Buscar» i «Tipo de activo»", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(screen.getByText("Buscar por nombre")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Buscar oportunidades...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Tipo de activo/ })).toHaveTextContent("Todos");
  });

  it("cercar per nom només mostra les guardades que hi coincideixen", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");

    await u.type(screen.getByPlaceholderText("Buscar oportunidades..."), "girona");
    await u.click(screen.getByRole("button", { name: "Buscar" }));

    expect(lastParams()).toEqual({ saved_only: true, name: "girona", type: null });
    expect(await screen.findByText("1 oportunidades guardadas")).toBeInTheDocument();
    expect(screen.queryByText("Expansión de BioPack")).not.toBeInTheDocument();
  });

  it("el filtre «Tipo de activo» s'aplica en canviar-lo i conserva la cerca", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");
    await u.type(screen.getByPlaceholderText("Buscar oportunidades..."), "e{Enter}");

    await u.click(screen.getByRole("button", { name: /Tipo de activo/ }));
    await u.click(screen.getByRole("option", { name: "Empresarial" }));

    expect(lastParams()).toEqual({ saved_only: true, name: "e", type: "equity" });
    expect(await screen.findByText("Expansión de BioPack")).toBeInTheDocument();
    expect(screen.queryByText("Piso en Girona")).not.toBeInTheDocument();
  });

  it("sense coincidències mostra el missatge de la cerca, no l'estat buit", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");

    await u.type(screen.getByPlaceholderText("Buscar oportunidades..."), "zzzz{Enter}");

    expect(await screen.findByText("No se encontraron oportunidades que coincidan con los criterios de búsqueda.")).toBeInTheDocument();
    expect(screen.queryByText("Todavía no has guardado ninguna oportunidad")).not.toBeInTheDocument();
  });
});

describe("Oportunidades guardadas: llista buida", () => {
  it("mostra «Todavía no has guardado ninguna oportunidad» sense caixa i «Explorar oportunidades» porta al catàleg", async () => {
    const u = user();
    server.saved = [];
    renderPage();

    const heading = await screen.findByRole("heading", { name: "Todavía no has guardado ninguna oportunidad" });
    // Sobre el fons de la pàgina: cap contenidor amb vora ni targeta al voltant.
    expect(heading.closest("[class*='border'], [class*='card']")).toBeNull();
    expect(screen.queryByText(/oportunidades guardadas$/)).not.toBeInTheDocument();

    await u.click(screen.getByRole("link", { name: "Explorar oportunidades" }));
    expect(screen.getByRole("heading", { name: "Catálogo" })).toBeInTheDocument();
  });
});

describe("Oportunidades guardadas: càrrega i errors", () => {
  it("mostra l'esquelet mentre carrega", () => {
    get.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByTestId("opportunities-skeleton")).toBeInTheDocument();
  });

  it("si falla, mostra l'error i «Reintentar» torna a consultar amb els mateixos filtres", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");
    get.mockRejectedValueOnce(new ApiError("Internal Server Error", 500, null));
    await u.type(screen.getByPlaceholderText("Buscar oportunidades..."), "girona{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(SAVED_OPPORTUNITIES_ERROR);
    await u.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(lastParams()).toEqual({ saved_only: true, name: "girona", type: null });
    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
  });
});
