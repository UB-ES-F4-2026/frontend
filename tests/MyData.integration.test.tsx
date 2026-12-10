import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import SessionManager from "../src/components/SessionManager";
import { useAuthStore } from "../src/store/useAuthStore";
import { useProfileStore } from "../src/store/useProfileStore";

// La mateixa composició que src/main.tsx (SessionManager + App) amb stores, router i servei HTTP
// reals. Només se simula fetch: cada test declara les rutes que el backend respondria.
type Handler = () => Promise<Response>;
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json" },
});
const reply = (body: unknown, status = 200): Handler => () => Promise.resolve(json(body, status));
// Respostes successives de la mateixa ruta; una petició de més fa fallar la consulta.
const inOrder = (...handlers: Handler[]): Handler => {
  let next = 0;
  return () => handlers[next++]?.() ?? Promise.reject(new Error("Resposta no prevista"));
};
// Resposta que el test allibera quan vol, per observar l'estat de càrrega.
const deferred = () => {
  let finish!: (response: Response) => void;
  const promise = new Promise<Response>((resolve) => { finish = resolve; });
  return { handler: (() => promise) as Handler, resolve: (response: Response) => act(async () => { finish(response); }) };
};
const serve = (routes: Record<string, Handler>) => fetchMock.mockImplementation((url, init) => {
  const handler = routes[`${init?.method} ${url}`];
  return handler ? handler() : Promise.reject(new Error(`Petició inesperada: ${init?.method} ${url}`));
});
const requests = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${url}`);

// Forma real de UserMeRead (backend: app/schemas/auth.py): la de l'entitat és PromotingEntityProfileRead.
const me = (entity: { legal_name: string; founding_year: number | null; location: string | null } | null = null) => ({
  id: 1, email: "laura@example.com", first_name: "Laura", last_name: "García López", phone: "+34612345678",
  created_at: "2026-10-27T10:00:00Z", is_promoter: entity !== null, is_moderator: false, entity,
  has_pending_moderation: false,
});
const ENTITY = { legal_name: "Empresa Ejemplo SL", founding_year: 2018, location: "Barcelona, España" };

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  // reset() també avorta la consulta pendent i invalida les respostes tardanes d'un test anterior.
  useProfileStore.getState().reset();
  useProfileStore.setState(useProfileStore.getInitialState(), true);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const renderApp = (path = "/my-data") => {
  render(<MemoryRouter initialEntries={[path]}><SessionManager /><App /></MemoryRouter>);
  return { user: userEvent.setup({ delay: null }) };
};
const tabNames = () =>
  within(screen.getByRole("navigation", { name: "Secciones de Mi espacio" })).getAllByRole("link").map((link) => link.textContent);
const field = (section: HTMLElement, label: string) =>
  within(section).getByText(label, { selector: "dt" }).nextElementSibling;
const INVESTOR_TABS = ["Mis datos", "Mi saldo", "Mis inversiones", "Oportunidades guardadas", "Notificaciones"];

describe("Mis datos: GET /api/auth/me amb el client HTTP real", () => {
  it("un compte sense entitat promotora veu les seves dades personals i cap apartat ni pestanya d'entitat", async () => {
    const profile = deferred();
    serve({ "GET /api/auth/me": inOrder(reply(me()), profile.handler) });
    renderApp();

    // La sessió es recupera primer; després la pàgina demana les dades del compte.
    expect(await screen.findByRole("heading", { level: 1, name: "Mis datos" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando tus datos…");
    expect(requests()).toEqual(["GET /api/auth/me", "GET /api/auth/me"]);
    const [, init] = fetchMock.mock.calls[1];
    expect(init?.credentials).toBe("include");
    expect(init?.body).toBeUndefined();

    await profile.resolve(json(me()));
    const personal = await screen.findByRole("region", { name: "Datos personales" });
    expect(field(personal, "Nombre")).toHaveTextContent("Laura");
    expect(field(personal, "Apellidos")).toHaveTextContent("García López");
    expect(field(personal, "Correo electrónico")).toHaveTextContent("laura@example.com");
    expect(field(personal, "Teléfono")).toHaveTextContent("+34 612 345 678");
    expect(screen.queryByRole("region", { name: "Entidad promotora" })).not.toBeInTheDocument();
    expect(tabNames()).toEqual(INVESTOR_TABS);
  });

  it("un compte amb entitat promotora veu l'apartat «Entidad promotora» i la pestanya «Mis oportunidades» al final", async () => {
    serve({ "GET /api/auth/me": reply(me(ENTITY)) });
    renderApp();

    const entity = await screen.findByRole("region", { name: "Entidad promotora" });
    expect(field(entity, "Razón social")).toHaveTextContent("Empresa Ejemplo SL");
    expect(field(entity, "Año de fundación")).toHaveTextContent("2018");
    expect(field(entity, "Ubicación")).toHaveTextContent("Barcelona, España");
    expect(screen.getByRole("region", { name: "Datos personales" })).toBeInTheDocument();
    expect(tabNames()).toEqual([...INVESTOR_TABS, "Mis oportunidades"]);
    expect(requests()).toEqual(["GET /api/auth/me", "GET /api/auth/me"]);
  });

  it("d'una entitat registrada només amb la raó social no mostra l'any ni la ubicació", async () => {
    serve({ "GET /api/auth/me": reply(me({ legal_name: "Promocions SL", founding_year: null, location: null })) });
    renderApp();

    const entity = await screen.findByRole("region", { name: "Entidad promotora" });
    expect(field(entity, "Razón social")).toHaveTextContent("Promocions SL");
    expect(within(entity).queryByText("Año de fundación")).not.toBeInTheDocument();
    expect(within(entity).queryByText("Ubicación")).not.toBeInTheDocument();
  });

  it("mostra un error recuperable i torna a consultar les dades en reintentar", async () => {
    serve({
      "GET /api/auth/me": inOrder(
        reply(me(ENTITY)),
        reply({ detail: "Service unavailable" }, 503),
        reply(me(ENTITY)),
      ),
    });
    const { user } = renderApp();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No se han podido cargar tus datos.");
    // La barra de «Mi espacio» continua disponible per anar a una altra secció.
    expect(tabNames()).toEqual([...INVESTOR_TABS, "Mis oportunidades"]);

    await user.click(within(alert).getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("region", { name: "Entidad promotora" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(requests()).toEqual(["GET /api/auth/me", "GET /api/auth/me", "GET /api/auth/me"]);
  });

  it("si la sessió caduca mentre es consulten les dades, porta al login sense mostrar cap error", async () => {
    serve({
      "GET /api/auth/me": inOrder(reply(me()), reply({ detail: "Invalid or missing session" }, 401)),
    });
    renderApp();

    expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
    expect(useAuthStore.getState().active_account).toBeNull();
    expect(screen.queryByRole("heading", { name: "Mi espacio" })).not.toBeInTheDocument();
    expect(screen.queryByText("No se han podido cargar tus datos.")).not.toBeInTheDocument();
  });
});
