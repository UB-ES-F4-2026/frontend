import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MyInvestmentsPage from "../src/pages/investments/MyInvestmentsPage";
import { useInvestmentStore } from "../src/store/useInvestmentStore";
import { useWalletStore } from "../src/store/useWalletStore";

const fetchMock = vi.fn();
const investments = {
  summary: { total_committed_cents: 100_000, commitments_count: 1, in_funding_count: 1 },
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
};

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json" },
});

beforeEach(() => {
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

// US03.2: dues aportacions separades a «Piso en Girona» (500,00 € i 1.000,00 €).
const twoCommitments = {
  summary: { total_committed_cents: 150_000, commitments_count: 2, in_funding_count: 2 },
  commitments: [
    { ...investments.commitments[0], id: 12, amount_cents: 50_000, created_at: "2026-11-24T10:00:00Z" },
    investments.commitments[0],
  ],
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
    expect(stat("Total comprometido")).toHaveTextContent("1.000,00 €");
    expect(stat("Inversiones")).toHaveTextContent("1");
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
    expect(stat("Total comprometido")).toHaveTextContent("1.500,00 €");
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
    expect(stat("Total comprometido")).toHaveTextContent("1.500,00 €");
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/me/commitments")).toHaveLength(2);
  });
});
