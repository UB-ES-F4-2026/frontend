import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyDataPage from "../src/pages/my-data/MyDataPage";
import { ApiError, fintechGet } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import { useProfileStore } from "../src/store/useProfileStore";

// Pàgina i store reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const get = vi.mocked(fintechGet);

const investor = { id: 1, email: "laura@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: false };
const promoter = { ...investor, id: 2, email: "promotora@example.com", is_promoter: true };

// Cos de UserMeRead (backend: app/schemas/auth.py): les dades del mockup de la US01.10.
const me = (overrides: Record<string, unknown> = {}) => ({
  id: 1, email: "laura@example.com", first_name: "Laura", last_name: "García López", phone: "+34612345678",
  created_at: "2026-10-27T10:00:00Z", is_promoter: false, is_moderator: false, entity: null,
  has_pending_moderation: false, ...overrides,
});
const ENTITY = { legal_name: "Empresa Ejemplo SL", founding_year: 2018, location: "Barcelona, España" };

let response: unknown;

const renderPage = () => render(<MyDataPage />);

const personalData = () => screen.findByRole("region", { name: "Datos personales" });
// Valor de la dada amb aquesta etiqueta dins d'un apartat.
const field = (section: HTMLElement, label: string) =>
  within(section).getByText(label, { selector: "dt" }).nextElementSibling;
const labels = (section: HTMLElement) =>
  within(section).getAllByRole("term").map((term) => term.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  useProfileStore.getState().reset();
  useProfileStore.setState(useProfileStore.getInitialState(), true);
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useAuthStore.setState({ active_account: investor, sessionChecked: true });
  response = me();
  get.mockImplementation(async (url: string) => {
    if (url !== "/auth/me") throw new Error(`Petició inesperada: ${url}`);
    if (response instanceof Error) throw response;
    return response;
  });
});

describe("Mis datos: títol i dades personals (US01.10 c3)", () => {
  it("mostra el títol, el subtítol i l'apartat «Datos personales» amb les dades del compte en ús", async () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Mis datos" })).toBeInTheDocument();
    expect(screen.getByText("Consulta la información de tu cuenta.")).toBeInTheDocument();
    const section = await personalData();
    expect(within(section).getByRole("heading", { level: 2, name: "Datos personales" })).toBeInTheDocument();
    expect(labels(section)).toEqual(["Nombre", "Apellidos", "Correo electrónico", "Teléfono"]);
    expect(field(section, "Nombre")).toHaveTextContent("Laura");
    expect(field(section, "Apellidos")).toHaveTextContent("García López");
    expect(field(section, "Correo electrónico")).toHaveTextContent("laura@example.com");
    expect(get).toHaveBeenCalledExactlyOnceWith("/auth/me", expect.anything());
  });

  it("mostra el telèfon amb el prefix del país separat", async () => {
    renderPage();

    expect(field(await personalData(), "Teléfono")).toHaveTextContent(/^\+34 612 345 678$/);
  });

  it("indica les dades personals que el compte no té informades", async () => {
    response = me({ last_name: null, phone: null });
    renderPage();
    const section = await personalData();

    expect(field(section, "Nombre")).toHaveTextContent("Laura");
    expect(field(section, "Apellidos")).toHaveTextContent("Sin indicar");
    expect(field(section, "Teléfono")).toHaveTextContent("Sin indicar");
  });
});

describe("Mis datos: entitat promotora (US01.10 c4 i c5)", () => {
  it("un compte sense entitat promotora només veu les seves dades personals", async () => {
    renderPage();

    expect(await personalData()).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Entidad promotora" })).not.toBeInTheDocument();
    expect(screen.queryByText("Razón social")).not.toBeInTheDocument();
  });

  it("un compte amb entitat promotora veu també la raó social, l'any de fundació i la ubicació", async () => {
    useAuthStore.setState({ active_account: promoter });
    response = me({ id: 2, email: "promotora@example.com", is_promoter: true, entity: ENTITY });
    renderPage();

    const entity = await screen.findByRole("region", { name: "Entidad promotora" });
    expect(within(entity).getByRole("heading", { level: 2, name: "Entidad promotora" })).toBeInTheDocument();
    expect(labels(entity)).toEqual(["Razón social", "Año de fundación", "Ubicación"]);
    expect(field(entity, "Razón social")).toHaveTextContent("Empresa Ejemplo SL");
    // Un any, no un import: sense separador de milers.
    expect(field(entity, "Año de fundación")).toHaveTextContent(/^2018$/);
    expect(field(entity, "Ubicación")).toHaveTextContent("Barcelona, España");
    // Les dades personals continuen al seu apartat, abans del de l'entitat.
    const personal = screen.getByRole("region", { name: "Datos personales" });
    expect(field(personal, "Correo electrónico")).toHaveTextContent("promotora@example.com");
    expect(personal.compareDocumentPosition(entity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ["sense any de fundació ni ubicació", { founding_year: null, location: null }, ["Razón social"]],
    ["sense any de fundació", { founding_year: null }, ["Razón social", "Ubicación"]],
    ["sense ubicació", { location: null }, ["Razón social", "Año de fundación"]],
  ])("d'una entitat %s només mostra les dades informades", async (_label, fields, expected) => {
    useAuthStore.setState({ active_account: promoter });
    response = me({ is_promoter: true, entity: { ...ENTITY, ...fields } });
    renderPage();

    const entity = await screen.findByRole("region", { name: "Entidad promotora" });
    expect(labels(entity)).toEqual(expected);
    expect(within(entity).queryByText("Sin indicar")).not.toBeInTheDocument();
  });
});

describe("Mis datos: càrrega i errors", () => {
  it("mostra la càrrega sense cap dada fins que arriba la resposta", async () => {
    let resolve!: (value: unknown) => void;
    get.mockReturnValue(new Promise((done) => { resolve = done; }));
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("Cargando tus datos…");
    expect(screen.queryByRole("region", { name: "Datos personales" })).not.toBeInTheDocument();

    await act(async () => resolve(me()));
    expect(await personalData()).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("mostra un error recuperable i torna a consultar les dades en reintentar", async () => {
    response = new ApiError("Server error", 500, null);
    const user = userEvent.setup();
    renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No se han podido cargar tus datos.");
    expect(screen.queryByRole("region", { name: "Datos personales" })).not.toBeInTheDocument();

    response = me();
    await user.click(within(alert).getByRole("button", { name: "Reintentar" }));

    expect(await personalData()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("tracta una resposta incompleta com un error, sense mostrar dades buides", async () => {
    response = { id: 1 };
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar tus datos.");
    expect(screen.queryByText("Sin indicar")).not.toBeInTheDocument();
  });

  it("amb la sessió caducada no mostra cap error: SessionManager ja porta al login", async () => {
    response = new ApiError("Invalid or missing session", 401, null);
    renderPage();

    await vi.waitFor(() => expect(useProfileStore.getState().status).toBe("error"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });
});

describe("Mis datos: compte en ús", () => {
  it("en canviar de compte torna a consultar i no mostra les dades de l'anterior", async () => {
    useAuthStore.setState({ active_account: promoter });
    response = me({ is_promoter: true, entity: ENTITY });
    renderPage();
    expect(await screen.findByRole("region", { name: "Entidad promotora" })).toBeInTheDocument();

    response = me({ email: "ada@example.com", first_name: "Ada" });
    act(() => useAuthStore.setState({ active_account: { ...investor, id: 3, email: "ada@example.com" } }));

    expect(field(await personalData(), "Nombre")).toHaveTextContent("Ada");
    expect(screen.queryByRole("region", { name: "Entidad promotora" })).not.toBeInTheDocument();
    expect(screen.queryByText("Empresa Ejemplo SL")).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("en sortir de la pàgina descarta les dades del store", async () => {
    const { unmount } = renderPage();
    await personalData();

    unmount();

    expect(useProfileStore.getState()).toMatchObject({ status: "idle", profile: null });
  });
});
