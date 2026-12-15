import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Opportunities from "../src/pages/opportunities/Opportunities";
import BusinessDetail from "../src/pages/opportunities/business/BusinessDetail";
import { ApiError, fintechDel, fintechGet, fintechPut } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import {
  SAVE_ERRORS,
  useOpportunityStore,
  type BusinessOpportunityGetResponse,
  type Opportunity,
} from "../src/store/useOpportunityStore";

// Pàgines i stores reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPut: vi.fn(),
  fintechDel: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const put = vi.mocked(fintechPut);
const del = vi.mocked(fintechDel);

const account = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z" };

const listItem = (overrides: Partial<Opportunity> = {}): Opportunity => ({
  id: 44,
  user_id: 10,
  type: "equity",
  title: "Expansión de BioPack",
  description: "Envases compostables.",
  location: "Sabadell, Barcelona, España",
  cover_image_url: null,
  target_amount_cents: 300_000_00,
  committed_cents: 184_500_00,
  deadline: "2099-12-15T22:59:00.000Z",
  date_published: "2026-11-02T09:00:00.000Z",
  date_closed: null,
  created_at: "2026-11-01T09:00:00.000Z",
  updated_at: "2026-11-01T09:00:00.000Z",
  ...overrides,
});

const detail = (overrides: Partial<BusinessOpportunityGetResponse> = {}): BusinessOpportunityGetResponse => ({
  id: 44,
  type: "equity",
  status: "published",
  title: "Expansión de BioPack",
  description: "Envases compostables.",
  location: "Sabadell, Barcelona, España",
  cover_image_url: null,
  target_amount_cents: 300_000_00,
  committed_cents: 184_500_00,
  minimum_contribution_cents: 250_00,
  date_published: "2026-11-02T09:00:00.000Z",
  deadline: "2099-12-15T22:59:00.000Z",
  server_time: "2026-11-22T12:00:00.000Z",
  promoter: {
    user_id: 10,
    legal_name: "BioPack Solutions SL",
    image_url: null,
    published_projects_count: 2,
    experience_years: 6,
    location: "Sabadell, Barcelona, España",
  },
  business: { sector: "energy", phase: "growth", pre_investment_valuation_cents: 2_700_000_00, equity_offered: "10" },
  ...overrides,
});

// Backend simulat: és qui sap quines oportunitats té guardades l'usuari (SSOT).
let server: { saved: Set<number>; detail: Partial<BusinessOpportunityGetResponse> };

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/opportunities" element={<Opportunities />} />
        <Route path="/opportunities/equity/:id" element={<BusinessDetail />} />
        <Route path="/login" element={<h1>Iniciar sesión</h1>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const user = () => userEvent.setup({ delay: null });
const bookmark = () => screen.getByRole("button", { name: "Guardar «Expansión de BioPack»" });
const path = () => screen.getByLabelText("Ruta actual");

beforeEach(() => {
  vi.resetAllMocks();
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useAuthStore.setState({ ...useAuthStore.getInitialState(), active_account: account, sessionChecked: true });
  server = { saved: new Set(), detail: {} };
  get.mockImplementation(async (url: string) => {
    if (url === "/opportunities") return [listItem({ saved: server.saved.has(44) })];
    if (url === "/opportunities/44") return detail({ ...server.detail, saved: server.saved.has(44) });
    throw new Error(`Petició inesperada: ${url}`);
  });
  put.mockImplementation(async () => {
    server.saved.add(44);
    return undefined;
  });
  del.mockImplementation(async () => {
    server.saved.delete(44);
    return undefined;
  });
});

describe("marcador al catàleg", () => {
  it("es mostra buit si l'oportunitat no està guardada i ple si ho està, segons el backend", async () => {
    renderAt("/opportunities");
    expect(await screen.findByRole("button", { name: "Guardar «Expansión de BioPack»", pressed: false })).toBeInTheDocument();

    server.saved.add(44);
    await useOpportunityStore.getState().fetchOpportunities();
    expect(await screen.findByRole("button", { name: "Guardar «Expansión de BioPack»", pressed: true })).toBeInTheDocument();
  });

  it("prémer el marcador buit la guarda, l'omple i no obre la fitxa", async () => {
    const u = user();
    renderAt("/opportunities");
    await screen.findByText("Expansión de BioPack");

    await u.click(bookmark());

    expect(put).toHaveBeenCalledOnce();
    expect(put).toHaveBeenCalledWith("/opportunities/44/saved");
    expect(bookmark()).toHaveAttribute("aria-pressed", "true");
    expect(path()).toHaveTextContent(/^\/opportunities$/);
  });

  it("prémer el marcador ple l'elimina de guardades i el buida", async () => {
    const u = user();
    server.saved.add(44);
    renderAt("/opportunities");
    await screen.findByRole("button", { name: "Guardar «Expansión de BioPack»", pressed: true });

    await u.click(bookmark());

    expect(del).toHaveBeenCalledWith("/opportunities/44/saved");
    expect(put).not.toHaveBeenCalled();
    expect(bookmark()).toHaveAttribute("aria-pressed", "false");
  });
});

describe("marcador a la fitxa", () => {
  it("guardar des de la fitxa omple el marcador a la fitxa i al catàleg", async () => {
    const u = user();
    renderAt("/opportunities/equity/44");
    await screen.findByRole("heading", { level: 1, name: "Expansión de BioPack" });
    expect(bookmark()).toHaveAttribute("aria-pressed", "false");

    await u.click(bookmark());
    expect(put).toHaveBeenCalledWith("/opportunities/44/saved");
    expect(bookmark()).toHaveAttribute("aria-pressed", "true");

    await u.click(screen.getByRole("link", { name: /Volver/ }));
    expect(await screen.findByRole("button", { name: "Guardar «Expansión de BioPack»", pressed: true })).toBeInTheDocument();
  });

  it("es manté sincronitzat: el que es guarda al catàleg surt ple a la fitxa, i el que s'hi treu surt buit al catàleg", async () => {
    const u = user();
    renderAt("/opportunities");
    await screen.findByText("Expansión de BioPack");
    await u.click(bookmark());

    // La targeta obre la fitxa, que torna a llegir l'estat del backend.
    await u.click(screen.getByText("Expansión de BioPack"));
    await screen.findByRole("heading", { level: 1, name: "Expansión de BioPack" });
    expect(bookmark()).toHaveAttribute("aria-pressed", "true");

    await u.click(bookmark());
    expect(del).toHaveBeenCalledWith("/opportunities/44/saved");
    await u.click(screen.getByRole("link", { name: /Volver/ }));

    expect(await screen.findByRole("button", { name: "Guardar «Expansión de BioPack»", pressed: false })).toBeInTheDocument();
  });

  it("una oportunitat tancada que no està guardada no mostra el marcador", async () => {
    server.detail = { status: "closed" };
    renderAt("/opportunities/equity/44");
    await screen.findByRole("heading", { level: 1, name: "Expansión de BioPack" });

    expect(screen.queryByRole("button", { name: /^Guardar/ })).not.toBeInTheDocument();
  });

  it("una oportunitat tancada que ja estava guardada manté el marcador per poder-la treure", async () => {
    const u = user();
    server.detail = { status: "closed" };
    server.saved.add(44);
    renderAt("/opportunities/equity/44");
    await screen.findByRole("heading", { level: 1, name: "Expansión de BioPack" });
    expect(bookmark()).toHaveAttribute("aria-pressed", "true");

    await u.click(bookmark());

    expect(del).toHaveBeenCalledWith("/opportunities/44/saved");
    // Ja no es pot tornar a guardar (el backend només guarda les publicades): el marcador desapareix.
    expect(screen.queryByRole("button", { name: /^Guardar/ })).not.toBeInTheDocument();
  });
});

describe("sense sessió", () => {
  beforeEach(() => {
    useAuthStore.setState({ active_account: null });
  });

  it("prémer el marcador al catàleg porta a l'inici de sessió sense guardar res", async () => {
    const u = user();
    renderAt("/opportunities");
    await screen.findByText("Expansión de BioPack");

    await u.click(bookmark());

    expect(screen.getByRole("heading", { name: "Iniciar sesión" })).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/login$/);
    expect(put).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  it("prémer el marcador a la fitxa porta a l'inici de sessió sense guardar res", async () => {
    const u = user();
    renderAt("/opportunities/equity/44");
    await screen.findByRole("heading", { level: 1, name: "Expansión de BioPack" });

    await u.click(bookmark());

    expect(path()).toHaveTextContent(/^\/login$/);
    expect(put).not.toHaveBeenCalled();
  });
});

describe("mentre es processa i errors", () => {
  it("desactiva el marcador mentre es processa i no envia peticions duplicades", async () => {
    const u = user();
    let finish!: () => void;
    put.mockReturnValue(new Promise((resolve) => { finish = () => resolve(undefined); }));
    renderAt("/opportunities");
    await screen.findByText("Expansión de BioPack");

    await u.click(bookmark());
    expect(bookmark()).toBeDisabled();
    expect(bookmark()).toHaveAttribute("aria-busy", "true");
    await u.click(bookmark());
    expect(put).toHaveBeenCalledOnce();

    finish();
    await vi.waitFor(() => expect(bookmark()).toBeEnabled());
    expect(bookmark()).toHaveAttribute("aria-pressed", "true");
  });

  it("si no es pot guardar, mostra l'error, el marcador continua buit i es pot tornar a provar", async () => {
    const u = user();
    put.mockRejectedValueOnce(new ApiError("Internal Server Error", 500, null));
    renderAt("/opportunities");
    await screen.findByText("Expansión de BioPack");

    await u.click(bookmark());

    expect(await screen.findByRole("alert")).toHaveTextContent(SAVE_ERRORS.save);
    expect(bookmark()).toHaveAttribute("aria-pressed", "false");
    expect(bookmark()).toBeEnabled();

    await u.click(bookmark());
    expect(bookmark()).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("si l'oportunitat ja no es pot guardar (404), ho indica", async () => {
    const u = user();
    put.mockRejectedValueOnce(new ApiError("Opportunity not available", 404, null));
    renderAt("/opportunities");
    await screen.findByText("Expansión de BioPack");

    await u.click(bookmark());

    expect(await screen.findByRole("alert")).toHaveTextContent(SAVE_ERRORS.not_available);
  });

  it("si no es pot treure, mostra l'error i el marcador continua ple", async () => {
    const u = user();
    server.saved.add(44);
    del.mockRejectedValueOnce(new ApiError("Opportunity could not be removed", 409, null));
    renderAt("/opportunities/equity/44");
    await screen.findByRole("button", { name: "Guardar «Expansión de BioPack»", pressed: true });

    await u.click(bookmark());

    expect(await screen.findByRole("alert")).toHaveTextContent(SAVE_ERRORS.remove);
    expect(bookmark()).toHaveAttribute("aria-pressed", "true");
  });

  it("amb la sessió caducada no mostra cap error: SessionManager ja porta al login", async () => {
    const u = user();
    put.mockRejectedValueOnce(new ApiError("Not authenticated", 401, null));
    renderAt("/opportunities");
    await screen.findByText("Expansión de BioPack");

    await u.click(bookmark());

    await vi.waitFor(() => expect(bookmark()).toBeEnabled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(bookmark()).toHaveAttribute("aria-pressed", "false");
  });
});
