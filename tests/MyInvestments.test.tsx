import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyInvestmentsPage from "../src/pages/investments/MyInvestmentsPage";
import { ApiError, fintechGet, fintechPost } from "../src/service/api";
import {
  useInvestmentStore,
  type CompletedInvestment,
  type Investment,
  type InvestmentOpportunity,
  type Investments,
} from "../src/store/useInvestmentStore";
import { useWalletStore } from "../src/store/useWalletStore";

// Pàgina i store reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);

// Part del resum de qui no té cap inversió completada.
const NO_INVESTMENTS = { total_invested_cents: 0, total_received_cents: 0 };
const post = vi.mocked(fintechPost);

const investment = (
  overrides: Partial<Omit<Investment, "opportunity">>,
  opportunity: Partial<InvestmentOpportunity> = {},
): Investment => ({
  id: 1,
  amount_cents: 10_000,
  created_at: "2026-11-11T10:00:00Z",
  estimated_equity: null,
  can_retire: false,
  ...overrides,
  opportunity: {
    id: 7,
    title: "Piso en Girona",
    type: "real_estate",
    funding_status: "in_funding",
    target_amount_cents: 7_200_000,
    committed_cents: 4_510_000,
    deadline: "2026-12-15T22:59:00Z",
    is_public: true,
    ...opportunity,
  },
});

// Les inversions del mockup, en l'ordre en què les envia el backend (la més recent primer).
const BIOPACK = investment(
  { id: 31, amount_cents: 100_000, created_at: "2026-11-12T10:00:00Z", estimated_equity: "0.03333333333333333333333333333" },
  { id: 44, title: "Expansión de BioPack: envases compostables", type: "equity", target_amount_cents: 30_000_000, committed_cents: 18_550_000 },
);
const GIRONA = investment({ id: 30, amount_cents: 10_000, created_at: "2026-11-11T10:00:00Z" });
const LLEIDA = investment(
  { id: 29, amount_cents: 50_000, created_at: "2026-11-03T10:00:00Z" },
  { id: 3, title: "Rehabilitación de edificio en Lleida", funding_status: "funded", target_amount_cents: 40_000_000, committed_cents: 40_000_000 },
);

// US08.3: inversions completades, una per oportunitat, amb les aportacions i els repartiments rebuts.
const completed = (
  overrides: Partial<Omit<CompletedInvestment, "opportunity">>,
  opportunity: Partial<InvestmentOpportunity> = {},
): CompletedInvestment => ({
  completed_at: "2026-11-01T10:00:00Z",
  estimated_equity: null,
  invested_cents: 100_000,
  received_cents: 0,
  contributions: [{ id: 80, amount_cents: 100_000, created_at: "2026-10-03T17:40:00Z" }],
  distributions: [],
  ...overrides,
  opportunity: {
    id: 35,
    title: "Local comercial Sant Antoni",
    type: "real_estate",
    funding_status: "funded",
    target_amount_cents: 2_000_000,
    committed_cents: 2_000_000,
    deadline: "2026-10-31T22:59:00Z",
    is_public: true,
    ...opportunity,
  },
});

// Dues aportacions (1.500,00 € i 500,00 €) i dos repartiments rebuts de 15,50 €.
const POBLENOU = completed(
  {
    completed_at: "2026-11-02T10:00:00Z",
    invested_cents: 200_000,
    received_cents: 3_100,
    contributions: [
      { id: 82, amount_cents: 50_000, created_at: "2026-10-12T09:15:00Z" },
      { id: 81, amount_cents: 150_000, created_at: "2026-10-03T17:40:00Z" },
    ],
    distributions: [
      { id: 13, amount_cents: 1_550, created_at: "2026-12-01T09:30:00Z" },
      { id: 12, amount_cents: 1_550, created_at: "2026-11-03T16:00:00Z" },
    ],
  },
  { id: 34, title: "Residencial Poblenou – 8 viviendas", target_amount_cents: 6_000_000, committed_cents: 6_000_000 },
);
// Completada, però encara sense cap repartiment.
const SANT_ANTONI = completed({});

const MOCKUP: Investments = {
  summary: { total_committed_cents: 160_000, commitments_count: 3, in_funding_count: 2, total_invested_cents: 300_000, total_received_cents: 3_100 },
  commitments: [BIOPACK, GIRONA, LLEIDA],
  investments: [POBLENOU, SANT_ANTONI],
};

const only = (...commitments: Investment[]): Investments => ({
  summary: { total_committed_cents: 0, commitments_count: commitments.length, in_funding_count: 0, ...NO_INVESTMENTS },
  commitments,
  investments: [],
});

// Només inversions completades, sense cap compromís reservat.
const onlyCompleted = (...investments: CompletedInvestment[]): Investments => ({
  summary: {
    total_committed_cents: 0,
    commitments_count: 0,
    in_funding_count: 0,
    total_invested_cents: investments.reduce((total, item) => total + item.invested_cents, 0),
    total_received_cents: investments.reduce((total, item) => total + item.received_cents, 0),
  },
  commitments: [],
  investments,
});

let response: Investments | Error;

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/my-investments"]}>
      <Routes>
        <Route path="/my-investments" element={<MyInvestmentsPage />} />
        <Route path="/opportunities" element={<h1>Catálogo</h1>} />
        <Route path="/opportunities/real-estate/:id" element={<h1>Detalle inmobiliario</h1>} />
        <Route path="/opportunities/equity/:id" element={<h1>Detalle empresarial</h1>} />
        <Route path="/my-balance" element={<h1>Mi saldo</h1>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const stat = (label: string) => within(screen.getByLabelText("Resumen")).getByText(label).nextElementSibling;
const cards = () => screen.getAllByRole("article");

beforeEach(() => {
  vi.resetAllMocks();
  useInvestmentStore.setState(useInvestmentStore.getInitialState(), true);
  useWalletStore.setState(useWalletStore.getInitialState(), true);
  response = MOCKUP;
  get.mockImplementation(async (url: string) => {
    if (url !== "/me/commitments") throw new Error(`Petició inesperada: ${url}`);
    if (response instanceof Error) throw response;
    return response;
  });
});

describe("Mis inversiones: resum", () => {
  it("mostra el capital invertit i el total rebut de les inversions completades, i els compromisos reservats", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(get).toHaveBeenCalledWith("/me/commitments", expect.anything());
    expect(screen.getByText("Consulta tus inversiones y los importes que has recibido de cada una.")).toBeInTheDocument();
    expect(stat("Capital invertido")).toHaveTextContent("3.000,00 €");
    expect(stat("Total recibido")).toHaveTextContent("31,00 €");
    expect(stat("Compromisos reservados")).toHaveTextContent("1.600,00 €");
  });

  it("indica que és un entorn de simulació", async () => {
    renderPage();

    expect(screen.getByText("Entorno de simulación. Estos importes no representan dinero real.")).toBeInTheDocument();
  });
});

describe("Mis inversiones: llista", () => {
  it("mostra primer les inversions completades i després els compromisos reservats, cada llista en l'ordre del backend", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(cards().map((card) => within(card).getByRole("heading", { level: 3 }).textContent)).toEqual([
      "Residencial Poblenou – 8 viviendas",
      "Local comercial Sant Antoni",
      "Expansión de BioPack: envases compostables",
      "Piso en Girona",
      "Rehabilitación de edificio en Lleida",
    ]);
  });

  it("mostra el tipus, la data, l'import, l'estat i el progrés actuals", async () => {
    renderPage();
    const card = await screen.findByRole("article", { name: "Piso en Girona" });

    expect(card).toHaveTextContent("Inmobiliaria");
    expect(card).toHaveTextContent(/Comprometida el 11 nov\.? 2026/);
    expect(within(card).getByText("Tu inversión").nextElementSibling).toHaveTextContent("100,00 €");
    expect(card).toHaveTextContent("En financiación");
    expect(card).toHaveTextContent("45.100,00 € de 72.000,00 € · 62,6 %");
  });

  it("si s'ha invertit dues vegades a la mateixa oportunitat, cada inversió apareix per separat", async () => {
    response = only(
      investment({ id: 41, amount_cents: 20_000, created_at: "2026-11-15T10:00:00Z" }),
      investment({ id: 40, amount_cents: 10_000, created_at: "2026-11-10T10:00:00Z" }),
    );
    renderPage();

    const giron = await screen.findAllByRole("article", { name: "Piso en Girona" });
    expect(giron).toHaveLength(2);
    expect(within(giron[0]).getByText("Tu inversión").nextElementSibling).toHaveTextContent("200,00 €");
    expect(within(giron[1]).getByText("Tu inversión").nextElementSibling).toHaveTextContent("100,00 €");
  });
});

describe("Mis inversiones: participació estimada", () => {
  it("una inversió d'1.000,00 € amb una valoració de 2.700.000 € i un objectiu de 300.000 € mostra 0,033 %", async () => {
    renderPage();
    const card = await screen.findByRole("article", { name: "Expansión de BioPack: envases compostables" });

    expect(card).toHaveTextContent("Empresarial");
    expect(within(card).getByText("Participación estimada").nextElementSibling).toHaveTextContent("0,033 %");
  });

  it("les inversions immobiliàries no mostren cap participació", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(screen.getAllByText("Participación estimada")).toHaveLength(1);
    expect(within(screen.getByRole("article", { name: "Piso en Girona" })).queryByText("Participación estimada")).not.toBeInTheDocument();
  });
});

describe("Mis inversiones: estat actual de l'oportunitat", () => {
  it("una oportunitat que ha assolit l'objectiu mostra «Financiación completada» i el progrés al 100 %", async () => {
    renderPage();
    const card = await screen.findByRole("article", { name: "Rehabilitación de edificio en Lleida" });

    expect(card).toHaveTextContent("Financiación completada");
    expect(within(card).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    expect(card).toHaveTextContent("· 100,0 %");
  });

  it("si la data límit ha passat sense assolir l'objectiu, mostra «Plazo finalizado»", async () => {
    response = only(investment({ id: 50 }, { title: "Nave logística en Reus", funding_status: "expired" }));
    renderPage();

    expect(await screen.findByRole("article", { name: "Nave logística en Reus" })).toHaveTextContent("Plazo finalizado");
  });

  it("l'aportació inicial a una oportunitat pròpia pendent de revisió no té enllaç al detall", async () => {
    response = {
      summary: { total_committed_cents: 500_000, commitments_count: 1, in_funding_count: 0, ...NO_INVESTMENTS },
      commitments: [
        investment(
          { id: 60, amount_cents: 500_000 },
          { id: 9, title: "Local comercial en Sabadell", funding_status: "pending_review", is_public: false },
        ),
      ],
      investments: [],
    };
    renderPage();

    const card = await screen.findByRole("article", { name: "Local comercial en Sabadell" });
    expect(card).toHaveTextContent("Pendiente de revisión");
    expect(within(card).queryByRole("link")).not.toBeInTheDocument();
    // Compta als compromisos reservats (ho calcula el backend).
    expect(stat("Compromisos reservados")).toHaveTextContent("5.000,00 €");
  });
});

describe("Mis inversiones: anar a l'oportunitat", () => {
  it("el títol obre el detall de l'oportunitat", async () => {
    const user = userEvent.setup();
    renderPage();

    const card = await screen.findByRole("article", { name: "Expansión de BioPack: envases compostables" });
    const link = within(card).getByRole("link", { name: "Expansión de BioPack: envases compostables" });
    expect(link).toHaveAttribute("href", "/opportunities/equity/44");
    await user.click(link);

    expect(screen.getByRole("heading", { name: "Detalle empresarial" })).toBeInTheDocument();
  });

  it.each([
    ["funded", "Rehabilitación de edificio en Lleida"],
    ["expired", "Nave logística en Reus"],
    ["closed", "Oficinas en Tarragona"],
  ] as const)("també enllaça al detall d'una oportunitat %s, que ja no surt al catàleg", async (fundingStatus, title) => {
    response = only(investment({ id: 70 }, { id: 12, title, funding_status: fundingStatus }));
    renderPage();

    const card = await screen.findByRole("article", { name: title });
    expect(within(card).getByRole("link", { name: title })).toHaveAttribute("href", "/opportunities/real-estate/12");
  });
});

describe("Mis inversiones: sense inversions", () => {
  it("mostra «Aún no has realizado ninguna inversión» i «Explorar oportunidades» porta al catàleg", async () => {
    const user = userEvent.setup();
    response = { summary: { total_committed_cents: 0, commitments_count: 0, in_funding_count: 0, ...NO_INVESTMENTS }, commitments: [], investments: [] };
    renderPage();

    expect(await screen.findByRole("heading", { name: "Aún no has realizado ninguna inversión" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Resumen")).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Explorar oportunidades" }));

    expect(screen.getByRole("heading", { name: "Catálogo" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/opportunities$/);
  });
});

describe("Mis inversiones: càrrega i errors", () => {
  it("indica que s'estan carregant les inversions", () => {
    get.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByText("Cargando tus inversiones…")).toBeInTheDocument();
  });

  it("si la consulta falla, mostra l'error i permet tornar-ho a provar", async () => {
    const user = userEvent.setup();
    response = new ApiError("Internal Server Error", 500, null);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar tus inversiones.");
    response = MOCKUP;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
  });

  it("amb la sessió caducada no mostra cap error: SessionManager ja porta al login", async () => {
    response = new ApiError("Not authenticated", 401, null);
    renderPage();

    await vi.waitFor(() => expect(useInvestmentStore.getState().status).toBe("error"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

// US03.2: dues aportacions separades a «Piso en Girona» (500,00 € i 1.000,00 €) que es poden retirar,
// i tres que no: termini acabat, objectiu assolit i aportació inicial del promotor.
const GIRONA_500 = investment({ id: 52, amount_cents: 50_000, created_at: "2026-11-26T10:00:00Z", can_retire: true }, {
  target_amount_cents: 30_000_000,
  committed_cents: 21_600_000,
});
const GIRONA_1000 = investment({ id: 51, amount_cents: 100_000, created_at: "2026-11-25T10:00:00Z", can_retire: true }, {
  target_amount_cents: 30_000_000,
  committed_cents: 21_600_000,
});
const EXPIRED = investment(
  { id: 50, amount_cents: 25_000, created_at: "2026-10-01T10:00:00Z" },
  { id: 8, title: "Local en Tarragona", funding_status: "expired", deadline: "2026-11-01T22:59:00Z" },
);
const INITIAL = investment(
  { id: 49, amount_cents: 200_000, created_at: "2026-09-01T10:00:00Z" },
  { id: 9, title: "Mi proyecto", is_public: false },
);
const RETIRABLE: Investments = {
  summary: { total_committed_cents: 425_000, commitments_count: 5, in_funding_count: 3, ...NO_INVESTMENTS },
  commitments: [GIRONA_500, GIRONA_1000, EXPIRED, LLEIDA, INITIAL],
  investments: [],
};

const retiredResponse = (committedCents: number) => ({
  commitment: { id: 52, opportunity_id: 7, amount_cents: 50_000, retired_at: "2026-12-07T10:00:00Z" },
  opportunity: { id: 7, target_amount_cents: 30_000_000, committed_cents: committedCents },
  wallet: { available_cents: 100_000, committed_cents: 375_000, currency: "eur" },
});

// La confirmació s'anuncia com a estat (la ruta simulada també és un <output>, amb el mateix rol).
const expectRetiredMessage = async () =>
  expect((await screen.findByText("Compromiso retirado correctamente")).closest("[role=status]")).toBeInTheDocument();

const retireButton = (card: HTMLElement) => within(card).queryByRole("button", { name: "Retirar compromiso" });

// Obre el diàleg de l'aportació de 500,00 € a «Piso en Girona».
const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  const [card] = await screen.findAllByRole("article", { name: "Piso en Girona" });
  await user.click(retireButton(card)!);
  return screen.findByRole("dialog", { name: "Retirar compromiso" });
};

describe("Mis inversiones: retirar compromiso (US03.2)", () => {
  beforeEach(() => {
    response = RETIRABLE;
  });

  it("c1 · mostra «Retirar compromiso» a la targeta de cada aportació retirable, amb la resta de dades", async () => {
    renderPage();
    const [first, second] = await screen.findAllByRole("article", { name: "Piso en Girona" });

    for (const card of [first, second]) {
      expect(retireButton(card)).toBeInTheDocument();
      expect(card).toHaveTextContent("Inmobiliaria");
      expect(card).toHaveTextContent("En financiación");
      expect(card).toHaveTextContent("216.000,00 € de 300.000,00 € · 72,0 %");
      expect(within(card).getByText("Tu inversión")).toBeInTheDocument();
    }
    expect(first).toHaveTextContent(/Comprometida el 26 nov\.? 2026/);
    expect(within(first).getByText("Tu inversión").nextElementSibling).toHaveTextContent("500,00 €");
  });

  it.each([
    ["c6 · termini acabat", "Local en Tarragona"],
    ["c7 · objectiu assolit", "Rehabilitación de edificio en Lleida"],
    ["c8 · aportació inicial del promotor", "Mi proyecto"],
  ])("%s: no mostra el botó", async (_, title) => {
    renderPage();

    const card = await screen.findByRole("article", { name: title });
    expect(retireButton(card)).not.toBeInTheDocument();
  });

  it("c2 · el diàleg mostra l'oportunitat, l'import, l'avís i els botons", async () => {
    const user = userEvent.setup();
    renderPage();

    const dialog = await openDialog(user);

    expect(within(dialog).getByText("Oportunidad").nextElementSibling).toHaveTextContent("Piso en Girona");
    expect(within(dialog).getByText("Importe comprometido").nextElementSibling).toHaveTextContent("500,00 €");
    expect(dialog).toHaveTextContent("El importe volverá a tu saldo disponible y dejarás de participar en esta inversión.");
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Confirmar retirada" })).toBeEnabled();
    expect(post).not.toHaveBeenCalled();
  });

  it("c3 i c4 · confirmar retira només l'aportació de 500,00 € i actualitza el resum, la llista i el saldo", async () => {
    const user = userEvent.setup();
    post.mockResolvedValueOnce(retiredResponse(21_550_000));
    renderPage();

    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));

    await expectRetiredMessage();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(post).toHaveBeenCalledExactlyOnceWith("/opportunities/7/commitments/52/retire", undefined, { skipSessionRedirect: true });
    expect(stat("Compromisos reservados")).toHaveTextContent("3.750,00 €");
    // L'aportació de 1.000,00 € continua compromesa, amb el capital i el progrés nous.
    const [remaining] = screen.getAllByRole("article", { name: "Piso en Girona" });
    expect(screen.getAllByRole("article", { name: "Piso en Girona" })).toHaveLength(1);
    expect(within(remaining).getByText("Tu inversión").nextElementSibling).toHaveTextContent("1.000,00 €");
    expect(remaining).toHaveTextContent("215.500,00 € de 300.000,00 €");
    // «Mi saldo» mostrarà el saldo que ha retornat el backend.
    expect(useWalletStore.getState().balance).toMatchObject({ available_cents: 100_000, committed_cents: 375_000 });
  });

  it("si es retira l'única aportació, es mostra l'estat buit amb el missatge de confirmació", async () => {
    const user = userEvent.setup();
    response = { summary: { total_committed_cents: 50_000, commitments_count: 1, in_funding_count: 1, ...NO_INVESTMENTS }, commitments: [GIRONA_500], investments: [] };
    post.mockResolvedValueOnce(retiredResponse(21_550_000));
    renderPage();

    await user.click(within(await openDialog(user)).getByRole("button", { name: "Confirmar retirada" }));

    await expectRetiredMessage();
    expect(screen.getByText("Aún no has realizado ninguna inversión")).toBeInTheDocument();
  });

  it.each([
    ["«Cancelar»", async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) =>
      user.click(within(dialog).getByRole("button", { name: "Cancelar" }))],
    ["el botó de tancar", async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) =>
      user.click(within(dialog).getByRole("button", { name: "Cerrar diálogo" }))],
    ["la tecla Escape", async (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
  ])("c5 · tancar amb %s torna a la llista sense canviar res", async (_, dismiss) => {
    const user = userEvent.setup();
    renderPage();

    const dialog = await openDialog(user);
    await dismiss(user, dialog);

    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(post).not.toHaveBeenCalled();
    expect(screen.queryByText("Compromiso retirado correctamente")).not.toBeInTheDocument();
    expect(stat("Compromisos reservados")).toHaveTextContent("4.250,00 €");
    expect(screen.getAllByRole("article", { name: "Piso en Girona" })).toHaveLength(2);
  });

  it("c9 · si ja no es pot retirar, avisa, bloqueja la confirmació i la targeta perd el botó", async () => {
    const user = userEvent.setup();
    post.mockRejectedValueOnce(new ApiError("Commitment can no longer be retired", 409, null));
    renderPage();

    const dialog = await openDialog(user);
    // El backend ja no la considera retirable: la llista es torna a llegir.
    response = { ...RETIRABLE, commitments: RETIRABLE.commitments.map((item) => ({ ...item, can_retire: false })) };
    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Este compromiso ya no se puede retirar.");
    expect(within(dialog).getByRole("button", { name: "Confirmar retirada" })).toBeDisabled();
    expect(stat("Compromisos reservados")).toHaveTextContent("4.250,00 €");

    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    for (const card of screen.getAllByRole("article")) expect(retireButton(card)).not.toBeInTheDocument();
  });

  it("c10 · un error inesperat avisa, no canvia res i es pot tornar a confirmar", async () => {
    const user = userEvent.setup();
    post.mockRejectedValueOnce(new ApiError("Internal Server Error", 500, null)).mockResolvedValueOnce(retiredResponse(21_550_000));
    renderPage();

    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("No se ha podido retirar el compromiso. Inténtalo de nuevo.");
    expect(stat("Compromisos reservados")).toHaveTextContent("4.250,00 €");
    expect(useWalletStore.getState().balance).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));
    await expectRetiredMessage();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("c12 · mentre es processa, la confirmació i el tancament queden bloquejats: una sola petició", async () => {
    const user = userEvent.setup();
    let resolve!: (value: unknown) => void;
    post.mockReturnValueOnce(new Promise((res) => { resolve = res; }));
    renderPage();

    const dialog = await openDialog(user);
    const confirm = within(dialog).getByRole("button", { name: "Confirmar retirada" });
    await user.click(confirm);

    expect(confirm).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(within(dialog).queryByRole("button", { name: "Cerrar diálogo" })).not.toBeInTheDocument();
    await user.click(confirm);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Retirar compromiso" })).toBeInTheDocument();

    resolve(retiredResponse(21_550_000));
    await expectRetiredMessage();
    expect(post).toHaveBeenCalledOnce();
  });

  it("tornar a obrir el diàleg amaga l'avís de la retirada anterior i no arrossega errors", async () => {
    const user = userEvent.setup();
    post.mockRejectedValueOnce(new ApiError("Internal Server Error", 500, null));
    renderPage();

    let dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirmar retirada" }));
    await within(dialog).findByRole("alert");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    dialog = await openDialog(user);
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
  });
});

const POBLENOU_TITLE = "Residencial Poblenou – 8 viviendas";
const PROFITABILITY =
  "Los repartos dependen del resultado de cada inversión y pueden ser inferiores o superiores al capital invertido. La plataforma no garantiza ninguna rentabilidad.";

const region = (card: HTMLElement, name: string) => within(card).getByRole("region", { name });
// Text de cada cel·la de les files de dades, amb els espais normalitzats (Intl usa espais no separables).
const rows = (container: HTMLElement) =>
  within(container)
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent?.replace(/\s+/g, " ")));

describe("Mis inversiones: imports rebuts dels repartiments (US08.3)", () => {
  it("c1 i c2 · la inversió mostra el total rebut i cada repartiment amb la data, l'hora i l'import, del més recent al més antic", async () => {
    renderPage();
    const card = await screen.findByRole("article", { name: POBLENOU_TITLE });

    expect(within(card).getByText("Total recibido").nextElementSibling).toHaveTextContent("31,00 €");
    const received = region(card, "Repartos recibidos");
    expect(within(received).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Fecha y hora", "Importe recibido"]);
    // En l'hora de la plataforma: 09:30 UTC és 10:30 a Madrid.
    expect(rows(received)).toEqual([
      [expect.stringMatching(/^1 dic\.? 2026, 10:30$/), "15,50 €"],
      [expect.stringMatching(/^3 nov\.? 2026, 17:00$/), "15,50 €"],
    ]);
  });

  it("c3 · el resum mostra el total rebut de totes les inversions", async () => {
    renderPage();
    await screen.findByRole("article", { name: POBLENOU_TITLE });

    expect(stat("Total recibido")).toHaveTextContent("31,00 €");
  });

  it("c4 · una inversió completada sense repartiments ho indica, i els compromisos reservats no en mostren res", async () => {
    renderPage();
    const card = await screen.findByRole("article", { name: "Local comercial Sant Antoni" });

    const received = region(card, "Repartos recibidos");
    expect(received).toHaveTextContent("Aún no has recibido ningún reparto.");
    expect(within(received).queryByRole("table")).not.toBeInTheDocument();
    expect(within(card).getByText("Total recibido").nextElementSibling).toHaveTextContent("0,00 €");
    for (const title of ["Expansión de BioPack: envases compostables", "Piso en Girona", "Rehabilitación de edificio en Lleida"]) {
      const reserved = screen.getByRole("article", { name: title });
      expect(within(reserved).queryByRole("region")).not.toBeInTheDocument();
      expect(reserved).not.toHaveTextContent(/reparto|recibido/i);
    }
  });

  it("c5 · amb alguna inversió completada mostra l'avís sobre la rendibilitat i on van els imports rebuts", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("article", { name: POBLENOU_TITLE });

    expect(screen.getByText(PROFITABILITY)).toBeInTheDocument();
    expect(screen.getByText(/Los importes recibidos se suman a tu saldo disponible y puedes retirarlos cuando quieras desde/)).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "«Mi saldo»" }));

    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-balance$/);
  });

  it("c5 · sense cap inversió completada no mostra els avisos dels repartiments", async () => {
    response = only(GIRONA);
    renderPage();
    await screen.findByRole("article", { name: "Piso en Girona" });

    expect(screen.queryByText(PROFITABILITY)).not.toBeInTheDocument();
    expect(screen.queryByText(/Los importes recibidos/)).not.toBeInTheDocument();
  });

  it("c7 · les aportacions a una oportunitat formen una sola inversió amb el total invertit, cada aportació i els repartiments una sola vegada", async () => {
    renderPage();
    const card = await screen.findByRole("article", { name: POBLENOU_TITLE });

    expect(screen.getAllByRole("article", { name: POBLENOU_TITLE })).toHaveLength(1);
    expect(card).toHaveTextContent("Inmobiliaria");
    expect(card).toHaveTextContent("Adquisición completada");
    expect(card).toHaveTextContent(/Completada el 2 nov\.? 2026/);
    expect(within(card).getByText("Invertido").nextElementSibling).toHaveTextContent("2.000,00 €");
    expect(within(card).getByRole("link", { name: POBLENOU_TITLE })).toHaveAttribute("href", "/opportunities/real-estate/34");
    const contributions = region(card, "Tus aportaciones");
    expect(within(contributions).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Fecha y hora", "Importe"]);
    expect(rows(contributions)).toEqual([
      [expect.stringMatching(/^12 oct\.? 2026, 11:15$/), "500,00 €"],
      [expect.stringMatching(/^3 oct\.? 2026, 19:40$/), "1.500,00 €"],
    ]);
    expect(rows(region(card, "Repartos recibidos"))).toHaveLength(2);
    // Ja no es pot retirar ni mostra el progrés del finançament.
    expect(within(card).queryByRole("button")).not.toBeInTheDocument();
    expect(within(card).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("una inversió completada empresarial mostra la participació estimada sobre el total invertit", async () => {
    response = onlyCompleted(completed({ estimated_equity: "10" }, { id: 36, title: "Obrador Sant Andreu", type: "equity" }));
    renderPage();

    const card = await screen.findByRole("article", { name: "Obrador Sant Andreu" });
    expect(card).toHaveTextContent("Empresarial");
    expect(within(card).getByText("Participación estimada").nextElementSibling).toHaveTextContent("10,0 %");
  });

  it("amb només inversions completades mostra la llista i el resum, no l'estat buit", async () => {
    response = onlyCompleted(SANT_ANTONI);
    renderPage();

    expect(await screen.findByRole("article", { name: "Local comercial Sant Antoni" })).toBeInTheDocument();
    expect(screen.queryByText("Aún no has realizado ninguna inversión")).not.toBeInTheDocument();
    expect(stat("Capital invertido")).toHaveTextContent("1.000,00 €");
    expect(stat("Compromisos reservados")).toHaveTextContent("0,00 €");
  });

  it("amb més de cinc repartiments mostra els cinc més recents; «Ver todo» els desplega i «Ver menos» els torna a plegar", async () => {
    const user = userEvent.setup();
    const distributions = Array.from({ length: 7 }, (_, index) => ({
      id: 100 - index,
      amount_cents: 1_000 + index,
      created_at: `2026-12-${String(10 - index).padStart(2, "0")}T10:00:00Z`,
    }));
    response = onlyCompleted(completed({ received_cents: 7_021, distributions }));
    renderPage();

    const received = region(await screen.findByRole("article", { name: "Local comercial Sant Antoni" }), "Repartos recibidos");
    expect(rows(received).map(([, amount]) => amount)).toEqual(["10,00 €", "10,01 €", "10,02 €", "10,03 €", "10,04 €"]);
    await user.click(within(received).getByRole("button", { name: "Ver todo" }));

    expect(rows(received)).toHaveLength(7);
    const collapse = within(received).getByRole("button", { name: "Ver menos" });
    expect(collapse).toHaveAttribute("aria-expanded", "true");
    await user.click(collapse);
    expect(rows(received)).toHaveLength(5);
    expect(within(received).getByRole("button", { name: "Ver todo" })).toHaveAttribute("aria-expanded", "false");
  });

  it("retirar un compromís reservat conserva les inversions completades i els seus totals", async () => {
    const user = userEvent.setup();
    response = {
      summary: { total_committed_cents: 50_000, commitments_count: 1, in_funding_count: 1, total_invested_cents: 200_000, total_received_cents: 3_100 },
      commitments: [GIRONA_500],
      investments: [POBLENOU],
    };
    post.mockResolvedValueOnce(retiredResponse(21_550_000));
    renderPage();

    await user.click(within(await openDialog(user)).getByRole("button", { name: "Confirmar retirada" }));

    await expectRetiredMessage();
    expect(screen.queryByRole("article", { name: "Piso en Girona" })).not.toBeInTheDocument();
    expect(screen.getByRole("article", { name: POBLENOU_TITLE })).toBeInTheDocument();
    expect(screen.queryByText("Aún no has realizado ninguna inversión")).not.toBeInTheDocument();
    expect(stat("Compromisos reservados")).toHaveTextContent("0,00 €");
    expect(stat("Capital invertido")).toHaveTextContent("2.000,00 €");
    expect(stat("Total recibido")).toHaveTextContent("31,00 €");
  });
});
