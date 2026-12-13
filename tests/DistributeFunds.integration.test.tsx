import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import SessionManager from "../src/components/SessionManager";
import { useAuthStore } from "../src/store/useAuthStore";
import { DISTRIBUTION_ERRORS, DISTRIBUTION_RETRY_DELAYS_MS, useDistributionStore } from "../src/store/useDistributionStore";
import { useOpportunityStore, type PromoterOpportunity } from "../src/store/useOpportunityStore";
import { useWalletStore } from "../src/store/useWalletStore";

// Repartir fons (US08.1) amb la mateixa composició que src/main.tsx (SessionManager + App):
// pàgines, stores, router i servei HTTP reals. Només se simula fetch.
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
const DISTRIBUTE = "POST /api/opportunities/34/distributions";
const LIST = "GET /api/me/opportunities";
const WALLET = "GET /api/me/wallet";
const HISTORY = "GET /api/me/opportunities/34/distributions";
const count = (request: string) => requests().filter((made) => made === request).length;
// Cossos JSON enviats al backend, en ordre.
const sentBodies = () => fetchMock.mock.calls
  .filter(([url, init]) => `${init?.method} ${url}` === DISTRIBUTE)
  .map(([, init]) => JSON.parse(String(init?.body)) as { amount_cents: number; idempotency_key: string });

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Formes reals del backend: UserRead (schemas/auth.py), PromoterOpportunitiesRead
// (schemas/opportunity.py), BalanceRead (schemas/wallet.py) i DistributionResultRead
// (schemas/distribution.py), tal com les descriu docs/backend/DISTRIBUTIONS.md.
const promoter = {
  id: 2, email: "promotora@example.com", first_name: "Laia", last_name: "Serra",
  phone: "+34612345678", created_at: "2026-11-09T12:00:00Z", is_promoter: true,
};
const POBLENOU: PromoterOpportunity = {
  id: 34, title: "Residencial Poblenou – 8 viviendas", type: "real_estate", funding_status: "funded",
  target_amount_cents: 120_000_000, committed_cents: 120_000_000, investors_count: 37,
  deadline: "2026-09-30T21:59:00Z", date_published: "2026-09-02T09:00:00Z", created_at: "2026-08-20T09:00:00Z",
  is_public: true, can_publish_announcements: true, can_manage: false,
  acquisition_completed_at: "2026-10-15T10:00:00Z", can_distribute: true,
};
const listWith = (opportunity: PromoterOpportunity) => ({
  summary: { committed_cents: 0, published_count: 1, in_funding_count: 0, pending_review_count: 0 },
  opportunities: [opportunity],
});
const wallet = (available_cents: number, committed_cents = 0) => ({ available_cents, committed_cents, currency: "eur" });
const RESULT = {
  distribution: { id: 12, opportunity_id: 34, amount_cents: 930_000, created_at: "2026-12-13T16:00:00Z" },
  investors_count: 37,
  promoter_share_cents: 46_500,
  wallet: wallet(1_616_500),
};
const conflict = (code: string, detail: string) => reply({ detail, code }, 409);
const COMMON = {
  "GET /api/auth/me": reply(promoter),
  "GET /api/promotingentity": reply([{ user_id: 2, legal_name: "Inversiones Mediterrània, S.L." }]),
  [HISTORY]: reply([]),
};

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useDistributionStore.getState().reset();
  useDistributionStore.setState(useDistributionStore.getInitialState(), true);
  useWalletStore.getState().reset();
  useWalletStore.setState(useWalletStore.getInitialState(), true);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// Els reintents sense resposta esperen: només es falsegen els setTimeout, i avancen amb el rellotge
// real perquè Testing Library continuï funcionant.
const fakeRetryWaits = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
const skipRetryWaits = () => act(() => vi.advanceTimersByTimeAsync(
  DISTRIBUTION_RETRY_DELAYS_MS.reduce((total, delay) => total + delay, 0),
));
const lost: Handler = () => Promise.reject(new TypeError("Failed to fetch"));

const renderApp = () => {
  render(<MemoryRouter initialEntries={["/my-opportunities"]}><SessionManager /><App /></MemoryRouter>);
  return userEvent.setup({ delay: null });
};
const dialog = () => within(screen.getByRole("dialog"));
const amountField = () => dialog().getByRole("textbox", { name: "Importe a repartir" });
// Obre el diàleg, espera el saldo, escriu l'import i passa al resum.
const openSummary = async (user: ReturnType<typeof userEvent.setup>, amount = "9300") => {
  const article = await screen.findByRole("article", { name: POBLENOU.title });
  await user.click(within(article).getByRole("button", { name: "Repartir fondos" }));
  await screen.findByRole("dialog", { name: "Repartir fondos" });
  await waitFor(() => expect(dialog().getByRole("button", { name: "Continuar" })).toBeEnabled());
  await user.type(amountField(), amount);
  await user.click(dialog().getByRole("button", { name: "Continuar" }));
  await dialog().findByRole("heading", { name: "Confirma el reparto" });
};
const confirmButton = () => dialog().getByRole("button", { name: /Confirmar reparto|Repartiendo…/ });

describe("Repartir fons: POST /api/opportunities/{id}/distributions amb la sessió real", () => {
  it("reparteix una sola vegada amb l'import en cèntims i la clau, i «Mi saldo» mostra el saldo nou", async () => {
    const distribution = deferred();
    serve({
      ...COMMON,
      [LIST]: reply(listWith(POBLENOU)),
      [DISTRIBUTE]: distribution.handler,
      // Els 500,00 € compromesos són d'una altra oportunitat: el repartiment no els toca.
      [WALLET]: inOrder(reply(wallet(2_500_000, 50_000)), reply(wallet(1_616_500, 50_000))),
    });
    const user = renderApp();

    await openSummary(user);
    await user.click(confirmButton());

    // Mentre s'envia: cap segona petició, ni per doble clic ni tancant el diàleg.
    expect(confirmButton()).toHaveTextContent("Repartiendo…");
    expect(confirmButton()).toBeDisabled();
    await user.click(confirmButton());
    await user.keyboard("{Escape}");
    expect(count(DISTRIBUTE)).toBe(1);
    const [, init] = fetchMock.mock.calls[requests().indexOf(DISTRIBUTE)];
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    const [body] = sentBodies();
    expect(body).toEqual({ amount_cents: 930_000, idempotency_key: expect.stringMatching(UUID_V4) });

    await distribution.resolve(json(RESULT, 201));

    expect(await dialog().findByRole("heading", { name: "Reparto realizado correctamente." })).toBeInTheDocument();
    expect(dialog().getByRole("status")).toHaveTextContent(
      "Has repartido 9.300,00 € entre 37 inversores. Tu saldo disponible ahora es de 16.165,00 €, incluidos los 465,00 € que te corresponden como inversor.",
    );

    await user.click(dialog().getByRole("button", { name: "Ver mi saldo" }));

    const balance = await screen.findByRole("region", { name: "Saldo disponible" });
    expect(await within(balance).findByText("16.165,00 €")).toBeInTheDocument();
    const [committed, total] = within(balance).getAllByRole("definition");
    expect(committed).toHaveTextContent("500,00 €");
    expect(total).toHaveTextContent("16.665,00 €");
    expect(count(DISTRIBUTE)).toBe(1);
  });

  it("«Volver» i «Cancelar» no envien cap repartiment", async () => {
    serve({ ...COMMON, [LIST]: reply(listWith(POBLENOU)), [WALLET]: reply(wallet(2_500_000)) });
    const user = renderApp();

    await openSummary(user);
    await user.click(dialog().getByRole("button", { name: "Volver" }));
    expect(amountField()).toHaveValue("9.300,00");
    await user.click(dialog().getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(count(DISTRIBUTE)).toBe(0);
  });

  it("si es perd la resposta, ho torna a enviar amb la mateixa clau i mostra el repartiment ja fet", async () => {
    fakeRetryWaits();
    serve({
      ...COMMON,
      [LIST]: reply(listWith(POBLENOU)),
      // El backend ha repartit però la resposta no arriba; el reintent retorna el mateix 201.
      [DISTRIBUTE]: inOrder(lost, reply(RESULT, 201)),
      [WALLET]: reply(wallet(2_500_000)),
    });
    const user = renderApp();

    await openSummary(user);
    await user.click(confirmButton());
    expect(confirmButton()).toHaveTextContent("Repartiendo…");
    await skipRetryWaits();

    expect(await dialog().findByRole("heading", { name: "Reparto realizado correctamente." })).toBeInTheDocument();
    expect(dialog().getByRole("status")).toHaveTextContent("Tu saldo disponible ahora es de 16.165,00 €");
    const [first, retry] = sentBodies();
    expect(retry).toEqual(first);
    expect(count(DISTRIBUTE)).toBe(2);
  });

  it("si continua sense resposta, no afirma que no s'hagi repartit i «Confirmar reparto» repeteix la mateixa petició", async () => {
    fakeRetryWaits();
    const badGateway = reply({ detail: "Bad Gateway" }, 502);
    serve({
      ...COMMON,
      [LIST]: reply(listWith(POBLENOU)),
      [DISTRIBUTE]: inOrder(lost, badGateway, lost, reply(RESULT, 201)),
      [WALLET]: reply(wallet(2_500_000)),
    });
    const user = renderApp();

    await openSummary(user);
    await user.click(confirmButton());
    await skipRetryWaits();

    expect(await dialog().findByRole("alert")).toHaveTextContent(DISTRIBUTION_ERRORS.failed);
    expect(dialog().getByText("No hemos podido confirmar si el reparto se ha realizado. Puedes reintentarlo aquí sin riesgo de repetirlo. Si cierras, comprueba tu saldo antes de volver a repartir.")).toBeInTheDocument();
    expect(dialog().queryByText("No se ha registrado ningún reparto ni ha cambiado ningún saldo.")).not.toBeInTheDocument();
    expect(count(DISTRIBUTE)).toBe(1 + DISTRIBUTION_RETRY_DELAYS_MS.length);

    await user.click(confirmButton());

    expect(await dialog().findByRole("heading", { name: "Reparto realizado correctamente." })).toBeInTheDocument();
    const [first, ...retries] = sentBodies();
    expect(retries).toEqual(Array(retries.length).fill(first));
  });

  it("si en confirmar el saldo ja no és suficient (409), no reparteix i el camp ho indica amb el saldo actual", async () => {
    serve({
      ...COMMON,
      [LIST]: reply(listWith(POBLENOU)),
      [DISTRIBUTE]: conflict("insufficient_balance", "Insufficient available balance"),
      [WALLET]: inOrder(reply(wallet(2_500_000)), reply(wallet(500_000))),
    });
    const user = renderApp();

    await openSummary(user);
    await user.click(confirmButton());

    expect(await dialog().findByRole("alert")).toHaveTextContent(DISTRIBUTION_ERRORS.insufficient_balance);
    await waitFor(() => expect(count(WALLET)).toBe(2));
    await user.click(dialog().getByRole("button", { name: "Volver" }));

    expect(dialog().getByText("Saldo disponible").nextElementSibling).toHaveTextContent("5.000,00 €");
    expect(amountField()).toHaveValue("9.300,00");
    expect(amountField()).toHaveAccessibleDescription(DISTRIBUTION_ERRORS.insufficient_balance);
    expect(dialog().getByRole("link", { name: /Ingresar fondos en «Mi saldo»/ })).toHaveAttribute("href", "/my-balance/deposit");
    await user.click(dialog().getByRole("button", { name: "Continuar" }));
    expect(amountField()).toHaveAccessibleDescription(DISTRIBUTION_ERRORS.insufficient_balance);
    expect(count(DISTRIBUTE)).toBe(1);
  });

  it("si l'oportunitat ja no admet repartiments (409), ho explica i, en tancar, la llista es torna a llegir", async () => {
    serve({
      ...COMMON,
      [LIST]: inOrder(reply(listWith(POBLENOU)), reply(listWith({ ...POBLENOU, can_distribute: false }))),
      [DISTRIBUTE]: conflict("acquisition_not_completed", "Acquisition not completed"),
      [WALLET]: reply(wallet(2_500_000)),
    });
    const user = renderApp();

    await openSummary(user);
    await user.click(confirmButton());

    expect(await dialog().findByRole("alert")).toHaveTextContent(DISTRIBUTION_ERRORS.failed);
    await user.click(dialog().getByRole("button", { name: "Cerrar diálogo" }));

    await waitFor(() => expect(count(LIST)).toBe(2));
    const article = await screen.findByRole("article", { name: POBLENOU.title });
    await waitFor(() => expect(within(article).queryByRole("button", { name: "Repartir fondos" })).not.toBeInTheDocument());
  });

  it("si la sessió ha caducat (401), porta al login sense cap missatge d'error", async () => {
    serve({
      ...COMMON,
      [LIST]: reply(listWith(POBLENOU)),
      [DISTRIBUTE]: reply({ detail: "Invalid or missing session" }, 401),
      [WALLET]: reply(wallet(2_500_000)),
    });
    const user = renderApp();

    await openSummary(user);
    await user.click(confirmButton());

    expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
    expect(screen.queryByText(DISTRIBUTION_ERRORS.failed)).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

// Historial de repartiments (US08.2): GET /api/me/opportunities/{id}/distributions.
describe("Historial de repartiments a «Mis oportunidades»", () => {
  const OLD = { id: 11, opportunity_id: 34, amount_cents: 930_000, created_at: "2026-11-03T09:00:00Z" };
  const history = () => screen.findByRole("region", { name: "Repartos" }).then((region) => within(region));
  const closeDialog = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(dialog().getByRole("button", { name }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  };

  it("després de repartir, l'historial i el total inclouen el repartiment sense tornar a llegir la llista", async () => {
    const reread = deferred();
    serve({
      ...COMMON,
      [LIST]: reply(listWith(POBLENOU)),
      [HISTORY]: inOrder(reply([OLD]), reread.handler),
      [DISTRIBUTE]: reply(RESULT, 201),
      [WALLET]: reply(wallet(2_500_000)),
    });
    const user = renderApp();
    expect(await (await history()).findByText("3 nov 2026, 10:00")).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls[requests().indexOf(HISTORY)];
    expect(init?.credentials).toBe("include");

    await openSummary(user);
    await user.click(confirmButton());
    await dialog().findByRole("heading", { name: "Reparto realizado correctamente." });
    await closeDialog(user, "Cerrar");

    // Mentre es torna a llegir, el total anterior ja no es mostra.
    expect((await history()).getByText("Cargando repartos…")).toBeInTheDocument();
    expect((await history()).queryByText(/Total repartido/)).not.toBeInTheDocument();
    await reread.resolve(json([RESULT.distribution, OLD]));

    const rows = (await history()).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("13 dic 2026, 17:00");
    expect((await history()).getByText(/Total repartido/)).toHaveTextContent("18.600,00 €");
    expect(count(HISTORY)).toBe(2);
    expect(count(LIST)).toBe(1);
  });

  it("si no es pot confirmar el repartiment, en tancar l'historial mostra si s'ha fet", async () => {
    fakeRetryWaits();
    serve({
      ...COMMON,
      [LIST]: reply(listWith(POBLENOU)),
      [HISTORY]: inOrder(reply([]), reply([RESULT.distribution])),
      [DISTRIBUTE]: lost,
      [WALLET]: reply(wallet(2_500_000)),
    });
    const user = renderApp();
    expect(await (await history()).findByText("Aún no has hecho ningún reparto.")).toBeInTheDocument();

    await openSummary(user);
    await user.click(confirmButton());
    await skipRetryWaits();
    await dialog().findByRole("alert");
    await closeDialog(user, "Cerrar diálogo");

    expect(await screen.findByText("13 dic 2026, 17:00")).toBeInTheDocument();
    expect((await history()).getByText(/Total repartido/)).toHaveTextContent("9.300,00 €");
  });

  it("un error de l'historial no afecta la targeta i «Reintentar» el recupera", async () => {
    serve({
      ...COMMON,
      [LIST]: reply(listWith(POBLENOU)),
      [HISTORY]: inOrder(reply({ detail: "Internal Server Error" }, 500), reply([OLD])),
    });
    const user = renderApp();

    expect(await (await history()).findByRole("alert")).toHaveTextContent("No se han podido cargar los repartos.");
    expect(screen.getByRole("button", { name: "Repartir fondos" })).toBeEnabled();
    await user.click((await history()).getByRole("button", { name: "Reintentar" }));

    expect(await (await history()).findByText("3 nov 2026, 10:00")).toBeInTheDocument();
    expect(count(LIST)).toBe(1);
  });

  it("si la sessió ha caducat (401), porta al login", async () => {
    serve({
      ...COMMON,
      [LIST]: reply(listWith(POBLENOU)),
      [HISTORY]: reply({ detail: "Invalid or missing session" }, 401),
    });
    renderApp();

    expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
  });
});
