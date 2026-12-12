import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RequireAuth from "../src/components/RequireAuth";
import PendingAcquisitionsPage from "../src/pages/moderation/PendingAcquisitionsPage";
import { ApiError, fintechGet } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import {
  MODERATION_DATA_ERROR,
  useModerationStore,
  type ModerationOpportunityDetail,
  type PendingAcquisition,
} from "../src/store/useModerationStore";
import type { BusinessOpportunityGetResponse, RealEstateOpportunityGetResponse } from "../src/store/useOpportunityStore";

// Pàgina, guarda de rutes, detall i store reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const get = vi.mocked(fintechGet);

const moderator = { id: 3, email: "moderador@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: true };
const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: false };

// Les adquisicions del mockup.
const GIRONA: PendingAcquisition = { id: 7, title: "Piso en Girona", type: "real_estate", target_amount_cents: 300_000_00, committed_cents: 300_000_00 };
const BIOPACK: PendingAcquisition = { id: 44, title: "Expansión BioPack", type: "equity", target_amount_cents: 150_000_00, committed_cents: 150_000_00 };

const realEstateDetail: RealEstateOpportunityGetResponse = {
  id: 7,
  user_id: 10,
  type: "real_estate",
  status: "published",
  title: "Piso en Girona",
  description: "Adquisición de un piso en el centro.\n\nZona céntrica con buena demanda de alquiler.",
  location: "Girona, Cataluña",
  cover_image_url: null,
  target_amount_cents: 300_000_00,
  committed_cents: 300_000_00,
  minimum_contribution_cents: 500_00,
  deadline: "2026-12-15T18:30:00.000Z",
  date_published: "2026-10-01T09:00:00.000Z",
  date_closed: null,
  created_at: "2026-09-25T10:00:00.000Z",
  updated_at: "2026-10-01T09:00:00.000Z",
  server_time: "2026-11-09T12:00:00.000Z",
  promoter: {
    user_id: 10,
    legal_name: "Promociones Mediterráneo S.L.",
    image_url: null,
    published_projects_count: 14,
    experience_years: 12,
    location: "Girona",
  },
  real_estate: {
    purpose: "acquisition",
    intended_use: "rental",
    asset_type: "residential",
    surface_m2: 90,
    planned_housing_units: 1,
    estimated_works_end: null,
    estimated_rental_start: null,
    public_latitude: null,
    public_longitude: null,
    images: [],
  },
};

const businessDetail: BusinessOpportunityGetResponse = {
  id: 44,
  type: "equity",
  status: "published",
  title: "Expansión BioPack",
  description: "Envases compostables.",
  location: "Sabadell, Barcelona, España",
  cover_image_url: null,
  target_amount_cents: 150_000_00,
  committed_cents: 150_000_00,
  minimum_contribution_cents: 250_00,
  date_published: "2026-11-02T09:00:00.000Z",
  deadline: "2026-12-15T22:59:00.000Z",
  server_time: "2026-11-22T12:00:00.000Z",
  promoter: {
    user_id: 10,
    legal_name: "BioPack Solutions SL",
    image_url: null,
    published_projects_count: 2,
    experience_years: 6,
    location: "Sabadell, Barcelona, España",
  },
  business: { sector: "energy", phase: "growth", pre_investment_valuation_cents: 1_350_000_00, equity_offered: "10" },
};

let list: PendingAcquisition[] | Error;
let details: Record<number, ModerationOpportunityDetail | Error>;

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/moderation/acquisitions"]}>
      <Routes>
        <Route path="/moderation/acquisitions" element={<RequireAuth moderator quiet><PendingAcquisitionsPage /></RequireAuth>} />
        <Route path="/moderation" element={<h1>Panel simulado</h1>} />
        <Route path="/login" element={<h1>Iniciar sesión</h1>} />
        <Route path="/" element={<h1>Inicio</h1>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const user = () => userEvent.setup({ delay: null });
const path = () => screen.getByLabelText("Ruta actual");
const table = () => screen.getByRole("table", { name: "Adquisiciones pendientes" });
const bodyRows = () => within(table()).getAllByRole("row").slice(1);
// Intl separa la xifra del «€» amb un espai no separable (U+00A0): es normalitza per comparar.
const cells = (row: HTMLElement) =>
  within(row).getAllByRole("cell").map((cell) => cell.textContent?.replace(/\u00a0/g, " "));
const dialog = () => screen.getByRole("dialog", { name: "Detalle de la oportunidad" });

beforeEach(() => {
  vi.resetAllMocks();
  useModerationStore.setState(useModerationStore.getInitialState(), true);
  useAuthStore.setState({ ...useAuthStore.getInitialState(), active_account: moderator, sessionChecked: true });
  list = [GIRONA, BIOPACK];
  details = { 7: realEstateDetail, 44: businessDetail };
  get.mockImplementation(async (url: string) => {
    if (url === "/moderation/acquisitions") {
      if (list instanceof Error) throw list;
      return list;
    }
    const match = /^\/moderation\/opportunities\/(\d+)$/.exec(url);
    if (match) {
      const detail = details[Number(match[1])];
      if (detail instanceof Error) throw detail;
      return detail;
    }
    throw new Error(`Petició inesperada: ${url}`);
  });
});

describe("Adquisiciones pendientes: pantalla i llista", () => {
  it("mostra el títol, el subtítol i «Volver al panel»", async () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Adquisiciones pendientes" })).toBeInTheDocument();
    expect(screen.getByText("Consulta y gestiona las oportunidades financiadas pendientes de completar.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver al panel" })).toBeInTheDocument();
    await screen.findByText("Piso en Girona");
  });

  it("mostra una taula amb el nom, el tipus, l'import objectiu i l'import finançat", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(get).toHaveBeenCalledWith("/moderation/acquisitions", expect.anything());
    expect(within(table()).getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Oportunidad", "Tipo", "Objetivo", "Financiado",
    ]);
    expect(bodyRows().map(cells)).toEqual([
      ["Piso en Girona", "Inmobiliaria", "300.000 €", "300.000 €"],
      ["Expansión BioPack", "Empresarial", "150.000 €", "150.000 €"],
    ]);
  });

  it("el nom és clicable per consultar el detall", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(within(bodyRows()[0]).getByRole("button", { name: "Piso en Girona" })).toBeInTheDocument();
  });

  it("mostra els cèntims només si n'hi ha", async () => {
    list = [{ ...GIRONA, committed_cents: 300_000_50, target_amount_cents: 300_000_50 }];
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(cells(bodyRows()[0])).toEqual(["Piso en Girona", "Inmobiliaria", "300.000,50 €", "300.000,50 €"]);
  });

  it("«Volver al panel» torna al panell de moderació", async () => {
    const u = user();
    renderPage();

    await u.click(screen.getByRole("link", { name: "Volver al panel" }));

    expect(screen.getByRole("heading", { name: "Panel simulado" })).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/moderation$/);
  });
});

describe("Adquisiciones pendientes: detall superposat", () => {
  it("el nom obre la mateixa fitxa de l'oportunitat en una finestra només de consulta", async () => {
    const u = user();
    renderPage();
    await u.click(await screen.findByRole("button", { name: "Piso en Girona" }));

    expect(get).toHaveBeenCalledWith("/moderation/opportunities/7", expect.anything());
    const modal = within(dialog());
    expect(await modal.findByRole("heading", { level: 1, name: "Piso en Girona" })).toBeInTheDocument();
    expect(modal.getAllByText("Girona, Cataluña").length).toBeGreaterThan(0);
    expect(modal.getByText("Promociones Mediterráneo S.L.")).toBeInTheDocument();
    // Només de consulta: sense invertir, guardar ni tornar.
    expect(modal.queryByRole("button", { name: /Quiero invertir/ })).not.toBeInTheDocument();
    expect(modal.queryByRole("button", { name: /^Guardar/ })).not.toBeInTheDocument();
    expect(modal.queryByRole("link", { name: /Volver a oportunidades/ })).not.toBeInTheDocument();
    // És una finestra sobre la llista: la ruta no canvia.
    expect(path()).toHaveTextContent(/^\/moderation\/acquisitions$/);
  });

  it("també obre la fitxa d'una oportunitat empresarial", async () => {
    const u = user();
    renderPage();
    await u.click(await screen.findByRole("button", { name: "Expansión BioPack" }));

    const modal = within(dialog());
    expect(await modal.findByRole("heading", { level: 1, name: "Expansión BioPack" })).toBeInTheDocument();
    expect(modal.getByText("BioPack Solutions SL")).toBeInTheDocument();
    expect(modal.queryByRole("button", { name: /Quiero invertir/ })).not.toBeInTheDocument();
  });

  it("la finestra té desplaçament vertical propi", async () => {
    const u = user();
    renderPage();
    await u.click(await screen.findByRole("button", { name: "Piso en Girona" }));
    await within(dialog()).findByRole("heading", { level: 1, name: "Piso en Girona" });

    expect(dialog().querySelector(".overflow-y-auto")).not.toBeNull();
  });

  it("la creu tanca la finestra i torna a la mateixa llista", async () => {
    const u = user();
    renderPage();
    await u.click(await screen.findByRole("button", { name: "Piso en Girona" }));
    await within(dialog()).findByRole("heading", { level: 1, name: "Piso en Girona" });

    await u.click(screen.getByRole("button", { name: "Cerrar detalle" }));

    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bodyRows()).toHaveLength(2);
    expect(path()).toHaveTextContent(/^\/moderation\/acquisitions$/);
  });

  it("si el detall no es pot carregar, ho indica dins la finestra amb «Reintentar»", async () => {
    const u = user();
    details[7] = new ApiError("Internal Server Error", 500, null);
    renderPage();
    await u.click(await screen.findByRole("button", { name: "Piso en Girona" }));

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(MODERATION_DATA_ERROR);
    details[7] = realEstateDetail;
    await u.click(within(dialog()).getByRole("button", { name: "Reintentar" }));

    expect(await within(dialog()).findByRole("heading", { level: 1, name: "Piso en Girona" })).toBeInTheDocument();
  });
});

describe("Adquisiciones pendientes: estat buit, càrrega i errors", () => {
  it("sense adquisicions mostra «No hay adquisiciones pendientes de completar.» sense taula ni caixa", async () => {
    list = [];
    renderPage();

    const message = await screen.findByText("No hay adquisiciones pendientes de completar.");
    expect(message.closest("[class*='border']")).toBeNull();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("si la llista no es pot carregar, mostra «No se han podido cargar los datos. Inténtalo de nuevo.» i «Reintentar»", async () => {
    const u = user();
    list = new ApiError("Internal Server Error", 500, null);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar los datos. Inténtalo de nuevo.");
    list = [GIRONA];
    await u.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("mentre carrega ho indica, sense taula ni estat buit", () => {
    get.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByText("Cargando las adquisiciones pendientes…")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText("No hay adquisiciones pendientes de completar.")).not.toBeInTheDocument();
  });
});

describe("Adquisiciones pendientes: accés restringit", () => {
  it("un compte que no és moderador torna a l'inici sense cap missatge ni dades", () => {
    useAuthStore.setState({ active_account: investor });
    renderPage();

    expect(screen.getByRole("heading", { name: "Inicio" })).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/$/);
    expect(screen.queryByText(/permisos/)).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it("sense sessió, porta a l'inici de sessió sense dades", () => {
    useAuthStore.setState({ active_account: null });
    renderPage();

    expect(screen.getByRole("heading", { name: "Iniciar sesión" })).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/login$/);
    expect(get).not.toHaveBeenCalled();
  });

  it("si el backend no reconeix el compte com a moderador (403), torna a l'inici sense missatge", async () => {
    list = new ApiError("Moderator required", 403, null);
    renderPage();

    expect(await screen.findByRole("heading", { name: "Inicio" })).toBeInTheDocument();
    expect(screen.queryByText(/permisos/)).not.toBeInTheDocument();
  });
});
