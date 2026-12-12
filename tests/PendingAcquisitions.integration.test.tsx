import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import SessionManager from "../src/components/SessionManager";
import { useAuthStore } from "../src/store/useAuthStore";
import { useModerationStore } from "../src/store/useModerationStore";
import { GIRONA, BIOPACK, realEstateDetail, businessDetail } from "./support/moderation";

// App, sessió, router, store i client HTTP reals; només se simula fetch.
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json" },
});
type Handler = () => Promise<Response>;
const reply = (body: unknown, status = 200): Handler => async () => json(body, status);
const moderator = { id: 3, email: "moderadora@example.com", first_name: "Ada", last_name: "QA",
  created_at: "2026-11-09T12:00:00Z", is_promoter: false, is_moderator: true };
const LIST = "GET /api/moderation/acquisitions";
const DETAIL = "GET /api/moderation/opportunities/7";
const deferred = () => {
  let finish!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => { finish = resolve; });
  return { handler: () => pending, resolve: (value: Response) => act(async () => { finish(value); }) };
};
const serve = (routes: Record<string, Handler>) => fetchMock.mockImplementation((url, init) => {
  const handler = routes[`${init?.method} ${url}`];
  if (!handler) throw new Error(`Petició inesperada: ${init?.method} ${url}`);
  return handler();
});
const requests = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${url}`);
const common = () => ({ "GET /api/auth/me": reply(moderator), [LIST]: reply([GIRONA, BIOPACK]),
  [DETAIL]: reply(realEstateDetail), "GET /api/moderation/opportunities/44": reply(businessDetail) });
const mount = () => {
  render(<MemoryRouter initialEntries={["/moderation/acquisitions"]}><SessionManager /><App /></MemoryRouter>);
  return userEvent.setup({ delay: null });
};
const openDetail = async (user: ReturnType<typeof userEvent.setup>, name = GIRONA.title) => {
  await user.click(await screen.findByRole("button", { name }));
  return within(screen.getByRole("dialog", { name: "Detalle de la oportunidad" }));
};

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useModerationStore.getState().closeDetail();
  useModerationStore.setState(useModerationStore.getInitialState(), true);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("US07.2: integració HTTP de les adquisicions pendents", () => {
  it("espera la llista, envia GET amb cookie i obre i tanca els dos detalls només de consulta", async () => {
    const list = deferred();
    serve({ ...common(), [LIST]: list.handler });
    const user = mount();
    expect(await screen.findByText("Cargando las adquisiciones pendientes…")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await list.resolve(json([GIRONA, BIOPACK]));
    expect(await screen.findByRole("table", { name: "Adquisiciones pendientes" })).toBeInTheDocument();

    for (const name of [GIRONA.title, BIOPACK.title]) {
      const modal = await openDetail(user, name);
      expect(await modal.findByRole("heading", { level: 1, name })).toBeInTheDocument();
      expect(modal.queryByRole("button", { name: /Quiero invertir|Guardar/ })).not.toBeInTheDocument();
      await user.click(modal.getByRole("button", { name: "Cerrar detalle" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }
    expect(requests()).toEqual(["GET /api/auth/me", LIST, DETAIL, "GET /api/moderation/opportunities/44"]);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.credentials).toBe("include");
      expect(init?.body).toBeUndefined();
      expect(new Headers(init?.headers).has("Authorization")).toBe(false);
    }
  });

  it("explica l'error de llista i permet reintentar sense mostrar un buit fals", async () => {
    let failed = true;
    serve({ ...common(), [LIST]: async () => failed ? json({ detail: "Error" }, 500) : json([]) });
    const user = mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar los datos. Inténtalo de nuevo.");
    expect(screen.queryByText("No hay adquisiciones pendientes de completar.")).not.toBeInTheDocument();
    failed = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("No hay adquisiciones pendientes de completar.")).toBeInTheDocument();
    expect(requests().filter((request) => request === LIST)).toHaveLength(2);
  });

  it("mostra la càrrega i l'error de detall dins del modal i permet recuperar-se", async () => {
    const detail = deferred();
    let failed = true;
    serve({ ...common(), [DETAIL]: () => failed ? detail.handler() : Promise.resolve(json(realEstateDetail)) });
    const user = mount();
    const modal = await openDetail(user);
    expect(modal.getByRole("status")).toHaveTextContent("Cargando la oportunidad…");
    await detail.resolve(json({ detail: "Error" }, 500));
    expect(await modal.findByRole("alert")).toHaveTextContent("No se han podido cargar los datos. Inténtalo de nuevo.");
    failed = false;
    await user.click(modal.getByRole("button", { name: "Reintentar" }));
    expect(await modal.findByRole("heading", { name: GIRONA.title })).toBeInTheDocument();
  });

  it.each([LIST, DETAIL])("un 403 de %s denega l'accés sense missatge ni reintent", async (resource) => {
    serve({ ...common(), [resource]: reply({ detail: "Moderator required" }, 403) });
    const user = mount();
    if (resource === DETAIL) await user.click(await screen.findByRole("button", { name: GIRONA.title }));
    expect(await screen.findByRole("heading", { name: /Encuentra tu próxima/ })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("forbidden")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("un 401 del detall neteja la sessió i porta al login", async () => {
    serve({ ...common(), [DETAIL]: reply({ detail: "Invalid session" }, 401) });
    const user = mount();
    await user.click(await screen.findByRole("button", { name: GIRONA.title }));
    expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
    expect(useAuthStore.getState().active_account).toBeNull();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([false, null])("sense permisos (%s) no demana dades privades", async (permission) => {
    serve({ "GET /api/auth/me": permission === null ? reply({ detail: "No session" }, 401)
      : reply({ ...moderator, is_moderator: permission }) });
    mount();
    expect(await screen.findByRole("heading", { name: permission === null ? "Iniciar sesión" : /Encuentra tu próxima/ })).toBeInTheDocument();
    expect(requests()).toEqual(["GET /api/auth/me"]);
  });
});
