import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import SessionManager from "../src/components/SessionManager";
import { useAuthStore } from "../src/store/useAuthStore";
import { useOpportunityEditStore } from "../src/store/useOpportunityEditStore";
import { useOpportunityStore } from "../src/store/useOpportunityStore";
import { useWalletStore } from "../src/store/useWalletStore";

// Editar una oportunitat (US06.2) amb SessionManager, App, stores, router i servei HTTP reals.
// Només se simula fetch i, com a CreateOpportunity.integration, react-leaflet, que no es pot
// dibuixar a jsdom (tests/support/reactLeaflet.tsx).
vi.mock("react-leaflet", async () => (await import("./support/reactLeaflet")).reactLeafletMock);

type Handler = () => Promise<Response>;
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json" },
});
const reply = (body: unknown, status = 200): Handler => () => Promise.resolve(json(body, status));
// Resposta que el test allibera quan vol, dins d'act: no depèn de la càrrega de la màquina.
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

// Formes reals del backend: UserRead, PromoterOpportunitiesRead i PromoterOpportunityEditRead.
const promoter = {
  id: 2, email: "promotora@example.com", first_name: "Ada", last_name: "Lovelace",
  phone: "+34612345678", created_at: "2026-11-09T12:00:00Z", is_promoter: true,
};
const list = {
  summary: { committed_cents: 0, published_count: 0, in_funding_count: 0, pending_review_count: 1 },
  opportunities: [{
    id: 31,
    title: "Construcción de bloque de pisos en Vilassar de Mar",
    type: "real_estate",
    funding_status: "pending_review",
    target_amount_cents: 100_000_000,
    committed_cents: 10_000_000,
    investors_count: 1,
    deadline: "2099-01-31T22:59:00Z",
    date_published: null,
    created_at: "2026-11-26T10:00:00Z",
    is_public: false,
    can_manage: true,
    can_publish_announcements: false,
  }],
};
const editable = {
  id: 31,
  type: "real_estate",
  status: "draft",
  funding_status: "pending_review",
  title: "Construcción de bloque de pisos en Vilassar de Mar",
  description: "Construcción de un bloque de viviendas en Vilassar de Mar.",
  location: { municipality: "Vilassar de Mar", province: "Barcelona", country: "España" },
  target_amount_cents: 100_000_000,
  committed_cents: 10_000_000,
  minimum_contribution_cents: 50_000,
  deadline: "2099-01-31T22:59:00Z",
  initial_contribution_cents: 10_000_000,
  real_estate: {
    purpose: "construction", intended_use: "sale", asset_type: "residential", surface_m2: "1250.50",
    planned_housing_units: 12, estimated_works_end: null, estimated_rental_start: null,
    public_latitude: null, public_longitude: null,
  },
  business: null,
  images: [
    { id: 5, content_type: "image/png", position: 0, url: "/api/opportunities/31/images/5" },
    { id: 6, content_type: "image/png", position: 1, url: "/api/opportunities/31/images/6" },
  ],
  date_published: null,
  can_manage: true,
};
const wallet = { available_cents: 800_000, committed_cents: 10_000_000, currency: "eur" };
const BASE = {
  "GET /api/auth/me": reply(promoter),
  "GET /api/promotingentity": reply([{ user_id: 2, legal_name: "Prova SL" }]),
  "GET /api/me/opportunities": reply(list),
  "GET /api/me/opportunities/31": reply(editable),
  "GET /api/me/wallet": reply(wallet),
};

// jsdom no crea adreces temporals per a les vistes prèvies: se simulen i es restauren.
const { createObjectURL, revokeObjectURL } = URL;

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useWalletStore.getState().reset();
  useWalletStore.setState(useWalletStore.getInitialState(), true);
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useOpportunityEditStore.getState().reset();
  useOpportunityEditStore.setState(useOpportunityEditStore.getInitialState(), true);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:vista-previa");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
});

const renderApp = (path: string) => {
  render(<MemoryRouter initialEntries={[path]}><SessionManager /><App /></MemoryRouter>);
  return userEvent.setup({ delay: null });
};
const editHeading = () => screen.findByRole("heading", { level: 1, name: "Editar oportunidad inmobiliaria" });
const titleField = () => screen.getByLabelText("Título");
const continueButton = () => screen.getByRole("button", { name: "Continuar" });

// Continua des d'«Información general» fins a «Revisión».
const goToReview = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(continueButton());
  await user.click(continueButton());
  await screen.findByText("8.000,00 €");
  await user.click(continueButton());
  await screen.findByRole("heading", { level: 2, name: "Revisión" });
};

describe("Editar una oportunitat: integració de pàgina, store i API", () => {
  it("des de Mis oportunidades, desa els canvis amb PATCH multipart i torna a la llista amb l'avís", async () => {
    serve({ ...BASE, "PATCH /api/opportunities/31": reply({ ...editable, title: "Bloque de pisos en Vilassar" }) });
    const user = renderApp("/my-opportunities");

    const card = await screen.findByRole("article", { name: "Construcción de bloque de pisos en Vilassar de Mar" });
    await user.click(within(card).getByRole("link", { name: "Editar" }));
    await editHeading();
    // La barra de «Mi espacio» continua visible amb «Mis oportunidades» seleccionada.
    const tabs = within(screen.getByRole("navigation", { name: "Secciones de Mi espacio" }));
    expect(tabs.getByRole("link", { name: "Mis oportunidades" })).toHaveAttribute("aria-current", "page");
    expect(titleField()).toHaveValue("Construcción de bloque de pisos en Vilassar de Mar");

    await user.clear(titleField());
    await user.type(titleField(), "Bloque de pisos en Vilassar");
    await user.click(screen.getByRole("button", { name: "Eliminar imagen 2" }));
    const file = new File(["imatge"], "fachada.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Añadir imágenes"), file);
    await goToReview(user);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Cambios guardados correctamente.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Mis oportunidades" })).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls.find(([url, options]) => options?.method === "PATCH" && url === "/api/opportunities/31")!;
    expect(init?.credentials).toBe("include");
    const body = init?.body as FormData;
    // Només el que ha canviat: el títol i les imatges desades que es conserven; la nova, a part.
    expect(JSON.parse(body.get("metadata") as string)).toEqual({ title: "Bloque de pisos en Vilassar", image_ids: [5] });
    expect(body.getAll("images")).toEqual([file]);
    expect(requests().filter((request) => request === "PATCH /api/opportunities/31")).toHaveLength(1);
    // La llista es torna a consultar per mostrar les dades desades.
    expect(requests().filter((request) => request === "GET /api/me/opportunities")).toHaveLength(2);
  });

  it("mostra la càrrega fins que arriben les dades actuals", async () => {
    const pending = deferred();
    serve({ ...BASE, "GET /api/me/opportunities/31": pending.handler });
    renderApp("/my-opportunities/31/edit");

    expect(await screen.findByText("Cargando la oportunidad…")).toBeInTheDocument();
    await pending.resolve(json(editable));

    expect(await editHeading()).toBeInTheDocument();
  });

  it("si l'oportunitat ja no es pot modificar en desar (409), ho indica i conserva les dades", async () => {
    serve({ ...BASE, "PATCH /api/opportunities/31": reply({ detail: "Opportunity can no longer be modified" }, 409) });
    const user = renderApp("/my-opportunities/31/edit");
    await editHeading();

    await user.clear(titleField());
    await user.type(titleField(), "Otro título");
    await goToReview(user);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Esta oportunidad ya no se puede modificar o cancelar.");
    expect(screen.getByRole("region", { name: "Información general" })).toHaveTextContent("Otro título");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  });

  it("si la sessió caduca en desar, porta a l'inici de sessió", async () => {
    const save = deferred();
    serve({ ...BASE, "PATCH /api/opportunities/31": save.handler });
    const user = renderApp("/my-opportunities/31/edit");
    await editHeading();
    await user.clear(titleField());
    await user.type(titleField(), "Otro título");
    await goToReview(user);

    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    await save.resolve(json({ detail: "Invalid or missing session" }, 401));

    expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
  });

  it("amb canvis, sortir per una pestanya de Mi espacio demana confirmació abans de descartar-los", async () => {
    serve(BASE);
    const user = renderApp("/my-opportunities/31/edit");
    await editHeading();
    await user.clear(titleField());
    await user.type(titleField(), "Otro título");

    const tabs = within(screen.getByRole("navigation", { name: "Secciones de Mi espacio" }));
    await user.click(tabs.getByRole("link", { name: "Mis oportunidades" }));
    const dialog = screen.getByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
    expect(titleField()).toHaveValue("Otro título");

    await user.click(tabs.getByRole("link", { name: "Mis oportunidades" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Descartar cambios" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Mis oportunidades" })).toBeInTheDocument();
    expect(requests()).not.toContain("PATCH /api/opportunities/31");
  });

  it("sense sessió, l'edició porta a l'inici de sessió sense demanar l'oportunitat", async () => {
    serve({ ...BASE, "GET /api/auth/me": reply({ detail: "Invalid or missing session" }, 401) });
    renderApp("/my-opportunities/31/edit");

    expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
    expect(requests()).toEqual(["GET /api/auth/me"]);
  });
});
