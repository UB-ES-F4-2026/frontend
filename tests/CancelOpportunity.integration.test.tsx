import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import SessionManager from "../src/components/SessionManager";
import { useAuthStore } from "../src/store/useAuthStore";
import { EDIT_ERRORS, useOpportunityEditStore } from "../src/store/useOpportunityEditStore";
import { useOpportunityStore, type PromoterOpportunity } from "../src/store/useOpportunityStore";
import { useWalletStore } from "../src/store/useWalletStore";

// Cancel·lació d'una oportunitat pròpia (US06.2) amb la mateixa composició que src/main.tsx
// (SessionManager + App): pàgines, stores, router i servei HTTP reals. Només se simula fetch.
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
const CANCEL = "POST /api/opportunities/8/cancel";
const LIST = "GET /api/me/opportunities";
const count = (request: string) => requests().filter((made) => made === request).length;

// Formes reals del backend: UserRead (schemas/auth.py), PromoterOpportunitiesRead i
// PromoterOpportunityEditRead (schemas/opportunity.py), BalanceRead (schemas/wallet.py).
const promoter = {
  id: 2, email: "promotora@example.com", first_name: "Laia", last_name: "Serra",
  phone: "+34612345678", created_at: "2026-11-09T12:00:00Z", is_promoter: true,
};
const card = (overrides: Partial<PromoterOpportunity> & Pick<PromoterOpportunity, "id" | "title">): PromoterOpportunity => ({
  type: "real_estate", funding_status: "in_funding", target_amount_cents: 100_000_000,
  committed_cents: 0, investors_count: 0, deadline: "2027-01-31T22:59:00Z",
  date_published: "2026-11-26T09:00:00Z", created_at: "2026-11-26T09:00:00Z", is_public: true, can_manage: false, can_publish_announcements: false,
  acquisition_completed_at: null, can_distribute: false,
  ...overrides,
});
// La del mockup: només hi ha l'aportació inicial de l'entitat (10.000,00 €), per això és gestionable.
const VILASSAR = card({
  id: 8, title: "Construcción de bloque de pisos en Vilassar de Mar", funding_status: "pending_review",
  committed_cents: 10_000_000, investors_count: 1, date_published: null, is_public: false, can_manage: true, can_publish_announcements: false,
});
const GIRONA = card({ id: 7, title: "Piso en Girona", committed_cents: 4_510_000, investors_count: 14 });
const BEFORE = {
  summary: { committed_cents: 4_510_000, published_count: 1, in_funding_count: 1, pending_review_count: 1 },
  opportunities: [VILASSAR, GIRONA],
};
// El backend ja no llista les cancel·lades.
const AFTER = {
  summary: { committed_cents: 4_510_000, published_count: 1, in_funding_count: 1, pending_review_count: 0 },
  opportunities: [GIRONA],
};
const CANCELLED = {
  id: 8, type: "real_estate", funding_status: "closed", title: VILASSAR.title, description: "Bloque de viviendas.",
  location: { municipality: "Vilassar de Mar", province: "Barcelona", country: "España" },
  target_amount_cents: 100_000_000, committed_cents: 0, minimum_contribution_cents: 50_000,
  deadline: "2027-01-31T22:59:00Z", initial_contribution_cents: null, real_estate: null, business: null,
  images: [], date_published: null, can_manage: false,
};
const wallet = (available_cents: number, committed_cents: number) => ({ available_cents, committed_cents, currency: "eur" });
const COMMON = {
  "GET /api/auth/me": reply(promoter),
  "GET /api/promotingentity": reply([{ user_id: 2, legal_name: "Prova SL" }]),
};

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useOpportunityEditStore.getState().reset();
  useOpportunityEditStore.setState(useOpportunityEditStore.getInitialState(), true);
  useWalletStore.getState().reset();
  useWalletStore.setState(useWalletStore.getInitialState(), true);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const renderApp = () => {
  render(<MemoryRouter initialEntries={["/my-opportunities"]}><SessionManager /><App /></MemoryRouter>);
  return userEvent.setup({ delay: null });
};
const dialog = () => within(screen.getByRole("alertdialog", { name: "Cancelar oportunidad" }));
const confirmButton = () => dialog().getByRole("button", { name: /Confirmar cancelación|Cancelando…/ });
const openCancel = async (user: ReturnType<typeof userEvent.setup>) => {
  const article = await screen.findByRole("article", { name: VILASSAR.title });
  await user.click(within(article).getByRole("button", { name: "Cancelar oportunidad" }));
  return screen.findByRole("alertdialog", { name: "Cancelar oportunidad" });
};
const stat = (label: string) => within(screen.getByLabelText("Resumen")).getByText(label).nextElementSibling;

describe("Cancel·lar una oportunitat: POST /api/opportunities/{id}/cancel amb la sessió real", () => {
  it("cancel·la una sola vegada, avisa, actualitza la llista i el resum, i «Mi saldo» mostra l'import retornat", async () => {
    const cancel = deferred();
    serve({
      ...COMMON,
      [LIST]: inOrder(reply(BEFORE), reply(AFTER)),
      [CANCEL]: cancel.handler,
      // L'aportació inicial de 10.000,00 € ja ha tornat al saldo disponible; els 500,00 € són d'una
      // altra oportunitat.
      "GET /api/me/wallet": reply(wallet(12_500_000, 50_000)),
    });
    const user = renderApp();

    await openCancel(user);
    expect(dialog().getByText(VILASSAR.title)).toBeInTheDocument();
    await user.click(confirmButton());

    // Mentre s'envia: cap segona petició, ni per doble clic ni tancant el diàleg.
    expect(confirmButton()).toHaveTextContent("Cancelando…");
    expect(confirmButton()).toBeDisabled();
    expect(dialog().getByRole("button", { name: "Volver" })).toBeDisabled();
    await user.click(confirmButton());
    await user.keyboard("{Escape}");
    expect(count(CANCEL)).toBe(1);
    const [, init] = fetchMock.mock.calls[requests().indexOf(CANCEL)];
    expect(init?.credentials).toBe("include");
    expect(init?.body).toBeUndefined();

    await cancel.resolve(json(CANCELLED));

    expect(await screen.findByText("Oportunidad cancelada correctamente.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole("article", { name: VILASSAR.title })).not.toBeInTheDocument());
    expect(await screen.findByRole("article", { name: "Piso en Girona" })).toBeInTheDocument();
    expect(stat("Pendientes de revisión")).toHaveTextContent("0");
    expect(count(LIST)).toBe(2);
    expect(count("GET /api/me/wallet")).toBe(1);

    // «Mi saldo» mostra el saldo nou: l'import compromès ha tornat al disponible.
    await user.click(within(screen.getByRole("navigation", { name: "Secciones de Mi espacio" })).getByRole("link", { name: "Mi saldo" }));
    const balance = await screen.findByRole("region", { name: "Saldo disponible" });
    expect(await within(balance).findByText("125.000,00 €")).toBeInTheDocument();
    const [committed, total] = within(balance).getAllByRole("definition");
    expect(committed).toHaveTextContent("500,00 €");
    expect(total).toHaveTextContent("125.500,00 €");
  });

  it("«Volver» no envia cap petició i la llista es manté", async () => {
    serve({ ...COMMON, [LIST]: reply(BEFORE) });
    const user = renderApp();

    await openCancel(user);
    await user.click(dialog().getByRole("button", { name: "Volver" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByRole("article", { name: VILASSAR.title })).toBeInTheDocument();
    expect(count(CANCEL)).toBe(0);
    expect(count(LIST)).toBe(1);
  });

  it("després d'un error del servidor, «Confirmar cancelación» ho torna a provar i la cancel·la", async () => {
    serve({
      ...COMMON,
      [LIST]: inOrder(reply(BEFORE), reply(AFTER)),
      [CANCEL]: inOrder(reply({ detail: "Internal Server Error" }, 500), reply(CANCELLED)),
      "GET /api/me/wallet": reply(wallet(12_500_000, 0)),
    });
    const user = renderApp();

    await openCancel(user);
    await user.click(confirmButton());

    expect(await dialog().findByRole("alert")).toHaveTextContent(EDIT_ERRORS.cancel);
    expect(screen.queryByText("Oportunidad cancelada correctamente.")).not.toBeInTheDocument();
    expect(count(LIST)).toBe(1);

    await user.click(confirmButton());

    expect(await screen.findByText("Oportunidad cancelada correctamente.")).toBeInTheDocument();
    expect(count(CANCEL)).toBe(2);
  });

  it("si ja té aportacions d'altres comptes (409), ho explica i, en tornar, la llista ja no ofereix les accions", async () => {
    const blocked = { ...VILASSAR, investors_count: 2, can_manage: false };
    serve({
      ...COMMON,
      [LIST]: inOrder(reply(BEFORE), reply({ ...BEFORE, opportunities: [blocked, GIRONA] })),
      [CANCEL]: reply({ detail: "Opportunity can no longer be modified" }, 409),
    });
    const user = renderApp();

    await openCancel(user);
    await user.click(confirmButton());

    expect(await dialog().findByRole("alert")).toHaveTextContent("Esta oportunidad ya no se puede modificar o cancelar.");
    expect(confirmButton()).toBeDisabled();

    await user.click(dialog().getByRole("button", { name: "Volver" }));

    await waitFor(() => expect(count(LIST)).toBe(2));
    const article = await screen.findByRole("article", { name: VILASSAR.title });
    await waitFor(() => expect(within(article).queryByRole("button", { name: "Cancelar oportunidad" })).not.toBeInTheDocument());
    expect(within(article).queryByRole("link", { name: "Editar" })).not.toBeInTheDocument();
    expect(count(CANCEL)).toBe(1);
  });

  it("si la sessió ha caducat (401), porta al login sense cap missatge d'error", async () => {
    serve({ ...COMMON, [LIST]: reply(BEFORE), [CANCEL]: reply({ detail: "Invalid or missing session" }, 401) });
    const user = renderApp();

    await openCancel(user);
    await user.click(confirmButton());

    expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
    expect(screen.queryByText(EDIT_ERRORS.cancel)).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
