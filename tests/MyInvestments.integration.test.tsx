import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import SessionManager from "../src/components/SessionManager";
import MyInvestmentsPage from "../src/pages/investments/MyInvestmentsPage";
import { useAuthStore } from "../src/store/useAuthStore";
import { useInvestmentStore } from "../src/store/useInvestmentStore";
import { useWalletStore } from "../src/store/useWalletStore";

const fetchMock = vi.fn();
// Part del resum de qui no té cap inversió completada.
const NO_INVESTMENTS = { total_invested_cents: 0, total_received_cents: 0 };
const investments = {
  summary: { total_committed_cents: 100_000, commitments_count: 1, in_funding_count: 1, ...NO_INVESTMENTS },
  commitments: [{
    id: 11,
    amount_cents: 100_000,
    created_at: "2026-11-23T10:00:00Z",
    estimated_equity: null,
    can_retire: true,
    opportunity: {
      id: 7,
      title: "Piso en Girona",
      type: "real_estate",
      funding_status: "in_funding",
      target_amount_cents: 7_200_000,
      committed_cents: 4_510_000,
      deadline: "2027-12-15T22:59:00Z",
      is_public: true,
    },
  }],
  investments: [],
};

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json" },
});

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useInvestmentStore.setState(useInvestmentStore.getInitialState(), true);
  useWalletStore.setState(useWalletStore.getInitialState(), true);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

const page = () => render(<MemoryRouter><MyInvestmentsPage /></MemoryRouter>);

describe("Mis inversiones: integración de página, store y API", () => {
  it("consulta los compromisos mediante el cliente HTTP real y muestra su resumen", async () => {
    fetchMock.mockResolvedValue(jsonResponse(investments));

    page();

    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/me/commitments", expect.objectContaining({
      method: "GET",
      credentials: "include",
    }));
    expect(within(screen.getByRole("article", { name: "Piso en Girona" })).getByText("1.000,00 €")).toBeInTheDocument();
  });

  it("muestra un error recuperable y vuelve a consultar los compromisos al reintentar", async () => {
    let fails = true;
    fetchMock.mockImplementation(() => Promise.resolve(fails
      ? jsonResponse({ detail: "Service unavailable" }, 503)
      : jsonResponse(investments)));
    const user = userEvent.setup({ delay: null });

    page();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar tus inversiones.");
    fails = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

// US08.3: la resposta del contracte de «Mis inversiones» (backend #179), amb un compromís reservat
// i una inversió completada de dues aportacions que ha rebut dos repartiments.
const withReceived = {
  summary: {
    total_committed_cents: 100_000,
    commitments_count: 1,
    in_funding_count: 1,
    total_invested_cents: 200_000,
    total_received_cents: 3_100,
  },
  commitments: investments.commitments,
  investments: [{
    opportunity: {
      id: 34,
      title: "Residencial Poblenou",
      type: "real_estate",
      funding_status: "funded",
      target_amount_cents: 6_000_000,
      committed_cents: 6_000_000,
      deadline: "2026-11-30T23:00:00Z",
      is_public: true,
    },
    completed_at: "2026-11-01T10:00:00Z",
    estimated_equity: null,
    invested_cents: 200_000,
    received_cents: 3_100,
    contributions: [
      { id: 22, amount_cents: 50_000, created_at: "2026-10-12T09:15:00Z" },
      { id: 19, amount_cents: 150_000, created_at: "2026-10-03T17:40:00Z" },
    ],
    distributions: [
      { id: 13, amount_cents: 1_550, created_at: "2026-12-01T09:30:00Z" },
      { id: 12, amount_cents: 1_550, created_at: "2026-11-03T16:00:00Z" },
    ],
  }],
};
const PROFITABILITY =
  "Los repartos dependen del resultado de cada inversión y pueden ser inferiores o superiores al capital invertido. La plataforma no garantiza ninguna rentabilidad.";

describe("Mis inversiones: imports rebuts dels repartiments (US08.3) amb el client HTTP real", () => {
  it("mostra la inversió completada amb les aportacions i els repartiments rebuts, els totals i l'avís", async () => {
    fetchMock.mockResolvedValue(jsonResponse(withReceived));

    page();

    const card = await screen.findByRole("article", { name: "Residencial Poblenou" });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/me/commitments", expect.objectContaining({
      method: "GET",
      credentials: "include",
    }));
    expect(within(card).getByText("Invertido").nextElementSibling).toHaveTextContent("2.000,00 €");
    expect(within(card).getByText("Total recibido").nextElementSibling).toHaveTextContent("31,00 €");
    expect(within(within(card).getByRole("region", { name: "Tus aportaciones" })).getAllByRole("row")).toHaveLength(3);
    const received = within(card).getByRole("region", { name: "Repartos recibidos" });
    expect(within(received).getAllByRole("row")).toHaveLength(3);
    expect(within(received).getAllByText("15,50 €")).toHaveLength(2);
    // El compromís reservat continua per separat, com fins ara.
    expect(screen.getByRole("article", { name: "Piso en Girona" })).toHaveTextContent("Tu inversión");
    const summary = within(screen.getByLabelText("Resumen"));
    expect(summary.getByText("Capital invertido").nextElementSibling).toHaveTextContent("2.000,00 €");
    expect(summary.getByText("Total recibido").nextElementSibling).toHaveTextContent("31,00 €");
    expect(summary.getByText("Compromisos reservados").nextElementSibling).toHaveTextContent("1.000,00 €");
    expect(screen.getByText(PROFITABILITY)).toBeInTheDocument();
  });

  it("una resposta sense les inversions completades mostra l'error, i «Reintentar» la torna a demanar", async () => {
    // Un backend anterior a la US08.3 només envia `commitments`: el total rebut seria fals.
    let legacy = true;
    const withoutInvestments = { summary: withReceived.summary, commitments: withReceived.commitments };
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(legacy ? withoutInvestments : withReceived)));
    const user = userEvent.setup({ delay: null });

    page();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar tus inversiones.");
    expect(screen.queryByLabelText("Resumen")).not.toBeInTheDocument();
    legacy = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("article", { name: "Residencial Poblenou" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

// US03.2: dues aportacions separades a «Piso en Girona» (500,00 € i 1.000,00 €).
const twoCommitments = {
  summary: { total_committed_cents: 150_000, commitments_count: 2, in_funding_count: 2, ...NO_INVESTMENTS },
  commitments: [
    { ...investments.commitments[0], id: 12, amount_cents: 50_000, created_at: "2026-11-24T10:00:00Z" },
    investments.commitments[0],
  ],
  investments: [],
};
const RETIRE_URL = "/api/opportunities/7/commitments/12/retire";
// Resposta de RetireCommitmentResultRead: capital de l'oportunitat i saldo ja actualitzats.
const retired = {
  commitment: { id: 12, opportunity_id: 7, amount_cents: 50_000, created_at: "2026-11-24T10:00:00Z", estimated_equity: null, retired_at: "2026-12-07T10:00:00Z" },
  opportunity: { id: 7, target_amount_cents: 7_200_000, committed_cents: 4_460_000 },
  wallet: { available_cents: 100_000, committed_cents: 100_000, currency: "eur" },
};

// Respon la llista a GET i, a la retirada, el que indiqui cada prova.
const routeFetch = (retire: () => Promise<Response>, list: () => unknown = () => twoCommitments) =>
  fetchMock.mockImplementation((url: string, init: RequestInit) => {
    if (url === "/api/me/commitments" && init.method === "GET") return Promise.resolve(jsonResponse(list()));
    if (url === RETIRE_URL && init.method === "POST") return retire();
    return Promise.reject(new Error(`Petició inesperada: ${init.method} ${url}`));
  });

const retireCalls = () => fetchMock.mock.calls.filter(([url]) => url === RETIRE_URL);
const stat = (label: string) => within(screen.getByLabelText("Resumen")).getByText(label).nextElementSibling;

const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  const [card] = await screen.findAllByRole("article", { name: "Piso en Girona" });
  await user.click(within(card).getByRole("button", { name: "Retirar compromiso" }));
  return screen.findByRole("dialog", { name: "Retirar compromiso" });
};

describe("Mis inversiones: retirar compromiso (US03.2) con el cliente HTTP real", () => {
  it("envía un solo POST de la aportación elegida, bloquea el diálogo mientras se procesa y actualiza la página y el saldo", async () => {
    let respond!: (response: Response) => void;
    routeFetch(() => new Promise((resolve) => { respond = resolve; }));
    const user = userEvent.setup({ delay: null });
    page();

    const dialog = await openDialog(user);
    const confirm = within(dialog).getByRole("button", { name: "Confirmar retirada" });
    await user.click(confirm);

    // Petició: ruta de l'aportació de 500,00 €, POST, amb la cookie de sessió i sense cos.
    expect(retireCalls()).toHaveLength(1);
    const [, init] = retireCalls()[0] as [string, RequestInit];
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
    expect(init.body).toBeUndefined();
    // Càrrega: un segon clic no envia res més.
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(retireCalls()).toHaveLength(1);

    respond(jsonResponse(retired));

    expect(await screen.findByText("Compromiso retirado correctamente")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(stat("Compromisos reservados")).toHaveTextContent("1.000,00 €");
    const remaining = screen.getByRole("article", { name: "Piso en Girona" });
    expect(remaining).toHaveTextContent("44.600,00 € de 72.000,00 €");
    expect(useWalletStore.getState().balance).toEqual({ available_cents: 100_000, committed_cents: 100_000, currency: "eur" });
    // La llista no es torna a demanar: s'actualitza amb la resposta.
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/me/commitments")).toHaveLength(1);
  });

  it("un error recuperable conserva la página y el saldo, y permite volver a confirmar", async () => {
    let fails = true;
    routeFetch(() => Promise.resolve(fails ? jsonResponse({ detail: "Service unavailable" }, 503) : jsonResponse(retired)));
    const user = userEvent.setup({ delay: null });
    page();

    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("No se ha podido retirar el compromiso. Inténtalo de nuevo.");
    expect(stat("Compromisos reservados")).toHaveTextContent("1.500,00 €");
    expect(useWalletStore.getState().balance).toBeNull();

    fails = false;
    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));
    expect(await screen.findByText("Compromiso retirado correctamente")).toBeInTheDocument();
    expect(retireCalls()).toHaveLength(2);
  });

  it("un 409 avisa que ya no se puede retirar y vuelve a leer la lista, que ya no ofrece el botón", async () => {
    let listed = twoCommitments;
    routeFetch(
      () => {
        listed = { ...twoCommitments, commitments: twoCommitments.commitments.map((item) => ({ ...item, can_retire: false })) };
        return Promise.resolve(jsonResponse({ detail: "Commitment can no longer be retired" }, 409));
      },
      () => listed,
    );
    const user = userEvent.setup({ delay: null });
    page();

    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Este compromiso ya no se puede retirar.");
    expect(within(dialog).getByRole("button", { name: "Confirmar retirada" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Retirar compromiso" })).not.toBeInTheDocument());
    expect(stat("Compromisos reservados")).toHaveTextContent("1.500,00 €");
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/me/commitments")).toHaveLength(2);
  });
});

// Tota l'aplicació, com a src/main.tsx (SessionManager + App), amb un router de memòria que permet
// tornar enrere com el botó del navegador: és l'única sortida mentre el diàleg processa la retirada.
describe("Mis inversiones: el 401 de una retirada solo cierra la sesión que la inició (US03.2)", () => {
  const accountA = { id: 1, email: "ada@example.com", first_name: "Ada", last_name: "Lovelace", phone: "+34612345678", created_at: "2026-11-09T12:00:00Z", is_promoter: false };
  const accountB = { ...accountA, id: 2, email: "grace@example.com", first_name: "Grace", last_name: "Hopper" };
  // B té una sola aportació, a una altra oportunitat.
  const investmentsB = {
    summary: { total_committed_cents: 30_000, commitments_count: 1, in_funding_count: 1, ...NO_INVESTMENTS },
    commitments: [{
      ...investments.commitments[0],
      id: 31,
      amount_cents: 30_000,
      opportunity: { ...investments.commitments[0].opportunity, id: 44, title: "Expansión de BioPack", type: "equity" },
    }],
    investments: [],
  };
  const unauthorized = () => jsonResponse({ detail: "Invalid or missing session" }, 401);

  // Rutes que el backend respondria; cada GET de la llista respon el compte que té la sessió.
  const serve = (retire: () => Promise<Response>) => fetchMock.mockImplementation((url: string, init: RequestInit) => {
    const session = () => useAuthStore.getState().active_account;
    switch (`${init.method} ${url}`) {
      // També «Mis datos», que s'obre en entrar a «Mi espacio», demana el perfil del compte actual.
      case "GET /api/auth/me": return Promise.resolve(jsonResponse(session()?.id === 2 ? accountB : accountA));
      case "GET /api/me/commitments": return Promise.resolve(jsonResponse(session()?.id === 2 ? investmentsB : twoCommitments));
      case `POST ${RETIRE_URL}`: return retire();
      case "POST /api/auth/logout": return Promise.resolve(new Response(null, { status: 204 }));
      case "POST /api/auth/login": return Promise.resolve(jsonResponse(accountB));
      default: return Promise.reject(new Error(`Petició inesperada: ${init.method} ${url}`));
    }
  });
  const requests = () => fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit).method} ${url}`);

  const renderApp = () => {
    const router = createMemoryRouter(
      [{ path: "*", element: <><SessionManager /><App /></> }],
      { initialEntries: ["/", "/my-investments"], initialIndex: 1 },
    );
    render(<RouterProvider router={router} />);
    return { router, user: userEvent.setup({ delay: null }), nav: screen.getByRole("navigation", { name: "Navegación principal" }) };
  };
  const investmentsHeading = () => screen.findByRole("heading", { level: 1, name: "Mis inversiones" });
  const loginHeading = () => screen.findByRole("heading", { level: 1, name: "Iniciar sesión" });

  beforeEach(() => {
    // reset() també invalida les respostes de saldo tardanes d'un test anterior.
    useWalletStore.getState().reset();
  });

  it("si A inicia la retirada y B entra antes del 401 de A, B continúa autenticado en la misma pantalla", async () => {
    let respond!: (response: Response) => void;
    serve(() => new Promise((resolve) => { respond = resolve; }));
    const { router, user, nav } = renderApp();

    // A confirma la retirada; el diàleg queda bloquejat mentre es processa.
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));
    expect(within(dialog).getByRole("button", { name: "Confirmar retirada" })).toBeDisabled();

    // A torna enrere amb el navegador, tanca la sessió i entra B, que obre «Mis inversiones».
    await act(async () => { await router.navigate(-1); });
    await user.click(within(nav).getByRole("button", { name: "Cerrar sesión" }));
    expect(await loginHeading()).toBeInTheDocument();
    await user.type(screen.getByLabelText("Correo electrónico"), accountB.email);
    await user.type(screen.getByLabelText("Contraseña"), "Password1");
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    await screen.findByRole("heading", { level: 1, name: /Encuentra tu próxima/ });
    // Des de la US01.10, «Mis inversiones» és una pestanya de «Mi espacio».
    await user.click(within(nav).getByRole("link", { name: "Mi espacio" }));
    await user.click(within(screen.getByRole("navigation", { name: "Secciones de Mi espacio" })).getByRole("link", { name: "Mis inversiones" }));
    expect(await screen.findByRole("article", { name: "Expansión de BioPack" })).toBeInTheDocument();

    // Arriba el 401 de la retirada d'A, que ja no té sessió.
    await act(async () => { respond(unauthorized()); });

    expect(await investmentsHeading()).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Expansión de BioPack" })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Piso en Girona" })).not.toBeInTheDocument();
    expect(stat("Compromisos reservados")).toHaveTextContent("300,00 €");
    expect(within(nav).getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
    expect(screen.queryByRole("heading", { level: 1, name: "Iniciar sesión" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(useAuthStore.getState().active_account?.id).toBe(2);
    expect(requests()).toEqual([
      "GET /api/auth/me", "GET /api/me/commitments", `POST ${RETIRE_URL}`,
      "POST /api/auth/logout", "POST /api/auth/login", "GET /api/auth/me", "GET /api/me/commitments",
    ]);
  });

  it("si la sesión sigue siendo la de A, el 401 de su retirada lleva al login", async () => {
    serve(() => Promise.resolve(unauthorized()));
    const { user, nav } = renderApp();

    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));

    expect(await loginHeading()).toBeInTheDocument();
    expect(useAuthStore.getState().active_account).toBeNull();
    expect(within(nav).queryByRole("button", { name: "Cerrar sesión" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Ni l'error de la retirada ni cap import de la pàgina abandonada.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryAllByText(/€/)).toHaveLength(0);
    // SessionManager neteja la sessió sense cridar logout.
    expect(requests()).toEqual(["GET /api/auth/me", "GET /api/me/commitments", `POST ${RETIRE_URL}`]);
  });
});
