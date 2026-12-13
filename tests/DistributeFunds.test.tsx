import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MyOpportunitiesPage from "../src/pages/my-opportunities/MyOpportunitiesPage";
import { ApiError, fintechGet, fintechPost } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import { DISTRIBUTION_ERRORS, DISTRIBUTION_RETRY_DELAYS_MS, useDistributionStore } from "../src/store/useDistributionStore";
import {
  useOpportunityStore,
  type PromoterOpportunities,
  type PromoterOpportunity,
} from "../src/store/useOpportunityStore";
import { useWalletStore, type WalletBalance } from "../src/store/useWalletStore";

// «Repartir fondos» (US08.1): pàgina, diàleg i stores reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const post = vi.mocked(fintechPost);
const promoter = { id: 2, email: "promotora@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: true };

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const opportunity = (overrides: Partial<PromoterOpportunity>): PromoterOpportunity => ({
  id: 1,
  title: "Oportunidad",
  type: "real_estate",
  funding_status: "in_funding",
  target_amount_cents: 10_000_000,
  committed_cents: 0,
  investors_count: 0,
  deadline: "2026-12-18T22:59:00Z",
  date_published: "2026-11-18T09:00:00Z",
  created_at: "2026-11-17T09:00:00Z",
  is_public: true,
  can_publish_announcements: true,
  can_manage: false,
  acquisition_completed_at: null,
  can_distribute: false,
  ...overrides,
});

// Les oportunitats del mockup.
const POBLENOU = opportunity({
  id: 34,
  title: "Residencial Poblenou – 8 viviendas",
  funding_status: "funded",
  target_amount_cents: 120_000_000,
  committed_cents: 120_000_000,
  investors_count: 37,
  deadline: "2026-09-30T21:59:00Z",
  date_published: "2026-09-02T09:00:00Z",
  acquisition_completed_at: "2026-10-15T10:00:00Z",
  can_distribute: true,
});
const BIOPACK = opportunity({
  id: 35,
  title: "Expansión de BioPack: envases compostables",
  type: "equity",
  committed_cents: 18_550_000,
  target_amount_cents: 30_000_000,
  investors_count: 112,
});
const LIST: PromoterOpportunities = {
  summary: { committed_cents: 18_550_000, published_count: 2, in_funding_count: 1, pending_review_count: 0 },
  opportunities: [BIOPACK, POBLENOU],
};

const wallet = (available_cents: number): WalletBalance => ({ available_cents, committed_cents: 0, currency: "eur" });
// Resposta 201 del contracte (backend DISTRIBUTIONS.md): 9.300,00 € entre 37 inversors.
const RESULT = {
  distribution: { id: 12, opportunity_id: 34, amount_cents: 930_000, created_at: "2026-12-13T16:00:00Z" },
  investors_count: 37,
  promoter_share_cents: 46_500,
  wallet: wallet(1_616_500),
};
const conflict = (code: string) => new ApiError("Conflict", 409, { detail: "Conflict", code });

// Saldos que retornen les consultes successives de GET /me/wallet; l'últim es repeteix.
let balances: WalletBalance[];

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderPage = () => {
  render(
    <MemoryRouter initialEntries={["/my-opportunities"]}>
      <Routes>
        <Route path="/my-opportunities" element={<MyOpportunitiesPage />} />
        <Route path="/my-balance" element={<h1>Mi saldo</h1>} />
        <Route path="/my-balance/deposit" element={<h1>Ingresar fondos</h1>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );
  return userEvent.setup();
};

const dialog = () => within(screen.getByRole("dialog"));
const amountField = () => dialog().getByRole("textbox", { name: "Importe a repartir" });
const listRequests = () => get.mock.calls.filter(([url]) => url === "/me/opportunities").length;
const walletRequests = () => get.mock.calls.filter(([url]) => url === "/me/wallet").length;
const sentKeys = () => post.mock.calls.map(([, body]) => (body as { idempotency_key: string }).idempotency_key);

const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  const article = await screen.findByRole("article", { name: POBLENOU.title });
  await user.click(within(article).getByRole("button", { name: "Repartir fondos" }));
  await screen.findByRole("dialog", { name: "Repartir fondos" });
  await waitFor(() => expect(dialog().getByText("Saldo disponible").nextElementSibling).toHaveTextContent("25.000,00 €"));
};

// Escriu l'import i passa al resum.
const continueWith = async (user: ReturnType<typeof userEvent.setup>, amount: string) => {
  await user.clear(amountField());
  await user.type(amountField(), amount);
  await user.click(dialog().getByRole("button", { name: "Continuar" }));
};

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve: (value: T) => act(async () => { resolve(value); }) };
};

beforeEach(() => {
  vi.resetAllMocks();
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useDistributionStore.getState().reset();
  useDistributionStore.setState(useDistributionStore.getInitialState(), true);
  useWalletStore.getState().reset();
  useWalletStore.setState(useWalletStore.getInitialState(), true);
  useAuthStore.setState({ active_account: promoter, sessionChecked: true });
  balances = [wallet(2_500_000)];
  get.mockImplementation(async (url: string) => {
    if (url === "/me/opportunities") return LIST;
    if (url === "/promotingentity") return [{ user_id: 2, legal_name: "Inversiones Mediterrània, S.L." }];
    if (url === "/me/wallet") return balances.length > 1 ? balances.shift() : balances[0];
    if (url === `/me/opportunities/${POBLENOU.id}/distributions`) return [];
    throw new Error(`Petició inesperada: ${url}`);
  });
});

describe("«Repartir fondos» a la llista", () => {
  it("només es mostra a les oportunitats amb l'adquisició completada", async () => {
    renderPage();

    const poblenou = await screen.findByRole("article", { name: POBLENOU.title });
    const biopack = screen.getByRole("article", { name: BIOPACK.title });

    expect(within(poblenou).getByRole("button", { name: "Repartir fondos" })).toBeInTheDocument();
    expect(within(biopack).queryByRole("button", { name: "Repartir fondos" })).not.toBeInTheDocument();
  });

  it("amb l'adquisició completada, l'estat i la data són els de l'adquisició", async () => {
    renderPage();

    const poblenou = await screen.findByRole("article", { name: POBLENOU.title });
    expect(within(poblenou).getAllByText("Adquisición completada")).toHaveLength(2);
    expect(within(poblenou).getByText("15 oct 2026")).toBeInTheDocument();
    expect(within(poblenou).queryByText("Fecha límite")).not.toBeInTheDocument();

    const biopack = screen.getByRole("article", { name: BIOPACK.title });
    expect(within(biopack).getByText("Fecha límite")).toBeInTheDocument();
    expect(within(biopack).queryByText("Adquisición completada")).not.toBeInTheDocument();
  });
});

describe("Repartir fondos: formulari", () => {
  it("mostra l'oportunitat, el saldo disponible, els inversors i l'import a repartir", async () => {
    const user = renderPage();

    await openDialog(user);

    expect(dialog().getByRole("heading", { name: "Repartir fondos" })).toBeInTheDocument();
    expect(dialog().getByText(POBLENOU.title)).toBeInTheDocument();
    expect(dialog().getByText("Inversores que lo recibirán").nextElementSibling).toHaveTextContent("37");
    expect(amountField()).toHaveFocus();
    expect(dialog().getByText("Se reparte de forma proporcional a lo que ha invertido cada inversor.")).toBeInTheDocument();
    expect(dialog().getByText(/La plataforma no garantiza ninguna rentabilidad\./)).toBeInTheDocument();
    expect(walletRequests()).toBe(1);
  });

  it.each(["Cancelar", "Cerrar diálogo"])("«%s» torna a «Mis oportunidades» sense repartir", async (name) => {
    const user = renderPage();
    await openDialog(user);
    await user.type(amountField(), "9300");

    await user.click(dialog().getByRole("button", { name }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole("article", { name: POBLENOU.title })).toBeInTheDocument();
  });

  it("Escape també el tanca sense repartir", async () => {
    const user = renderPage();
    await openDialog(user);

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    ["buit", ""],
    ["0", "0"],
    ["amb més de dos decimals", "12,345"],
  ])("un import %s mostra «Introduce un importe válido.» al camp i no continua", async (_, amount) => {
    const user = renderPage();
    await openDialog(user);

    if (amount) await user.type(amountField(), amount);
    await user.click(dialog().getByRole("button", { name: "Continuar" }));

    expect(amountField()).toHaveAttribute("aria-invalid", "true");
    expect(amountField()).toHaveAccessibleDescription(DISTRIBUTION_ERRORS.invalid_amount);
    expect(dialog().getByRole("heading", { name: "Repartir fondos" })).toBeInTheDocument();
    expect(dialog().queryByRole("link", { name: /Ingresar fondos/ })).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("un import superior al saldo mostra «No tienes saldo disponible suficiente.» i l'enllaç per ingressar fons", async () => {
    const user = renderPage();
    await openDialog(user);

    await continueWith(user, "30000");

    expect(amountField()).toHaveAccessibleDescription(DISTRIBUTION_ERRORS.insufficient_balance);
    expect(dialog().queryByText("Se reparte de forma proporcional a lo que ha invertido cada inversor.")).not.toBeInTheDocument();
    await user.click(dialog().getByRole("link", { name: /Ingresar fondos en «Mi saldo»/ }));
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent("/my-balance/deposit");
    expect(post).not.toHaveBeenCalled();
  });

  it("en tornar a escriure, l'error desapareix", async () => {
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "30000");

    await user.type(amountField(), "{Backspace}");

    expect(amountField()).not.toHaveAttribute("aria-invalid", "true");
    expect(dialog().queryByText(DISTRIBUTION_ERRORS.insufficient_balance)).not.toBeInTheDocument();
    expect(dialog().getByText("Se reparte de forma proporcional a lo que ha invertido cada inversor.")).toBeInTheDocument();
  });

  it("mentre es llegeix el saldo, ho indica i no deixa continuar", async () => {
    const reading = deferred<WalletBalance>();
    get.mockImplementation(async (url: string) => {
      if (url === "/me/opportunities") return LIST;
      if (url === "/promotingentity") return [];
      if (url === "/me/wallet") return reading.promise;
      throw new Error(`Petició inesperada: ${url}`);
    });
    const user = renderPage();
    const article = await screen.findByRole("article", { name: POBLENOU.title });
    await user.click(within(article).getByRole("button", { name: "Repartir fondos" }));

    expect(await dialog().findByText("Cargando…")).toBeInTheDocument();
    await user.type(amountField(), "100");
    expect(dialog().getByRole("button", { name: "Continuar" })).toBeDisabled();

    await reading.resolve(wallet(2_500_000));

    expect(dialog().getByText("Saldo disponible").nextElementSibling).toHaveTextContent("25.000,00 €");
    expect(dialog().getByRole("button", { name: "Continuar" })).toBeEnabled();
    expect(amountField()).toHaveValue("100");
  });

  it("si no es pot llegir el saldo, no deixa continuar i es pot tornar a provar", async () => {
    get.mockImplementation(async (url: string) => {
      if (url === "/me/opportunities") return LIST;
      if (url === "/promotingentity") return [];
      if (url === "/me/wallet") {
        if (walletRequests() === 1) throw new ApiError("Internal Server Error", 500, null);
        return wallet(2_500_000);
      }
      throw new Error(`Petició inesperada: ${url}`);
    });
    const user = renderPage();
    const article = await screen.findByRole("article", { name: POBLENOU.title });
    await user.click(within(article).getByRole("button", { name: "Repartir fondos" }));

    expect(await dialog().findByText("No se ha podido consultar tu saldo.")).toBeInTheDocument();
    expect(dialog().getByText("Saldo disponible").nextElementSibling).toHaveTextContent("No disponible");
    expect(dialog().getByRole("button", { name: "Continuar" })).toBeDisabled();

    await user.click(dialog().getByRole("button", { name: "Reintentar" }));

    await waitFor(() => expect(dialog().getByText("Saldo disponible").nextElementSibling).toHaveTextContent("25.000,00 €"));
    expect(dialog().getByRole("button", { name: "Continuar" })).toBeEnabled();
  });
});

// Espera un fotograma: el FocusScope del modal recol·loca el focus perdut en el següent.
const nextFrame = () => act(() => new Promise<void>((done) => { requestAnimationFrame(() => done()); }));

describe("Repartir fondos: focus amb teclat", () => {
  it("amb Enter al camp, el resum comença a «Volver» i «Volver» torna al camp", async () => {
    const user = renderPage();
    await openDialog(user);

    await user.type(amountField(), "9300{Enter}");
    await dialog().findByRole("heading", { name: "Confirma el reparto" });
    await nextFrame();

    expect(dialog().getByRole("button", { name: "Volver" })).toHaveFocus();

    await user.keyboard("{Enter}");
    await nextFrame();

    expect(amountField()).toHaveFocus();
    expect(amountField()).toHaveValue("9.300");
  });

  it("amb el teclat, confirmar porta el focus a «Cerrar»", async () => {
    post.mockResolvedValue(RESULT);
    const user = renderPage();
    await openDialog(user);
    await user.type(amountField(), "9300{Enter}");
    await dialog().findByRole("heading", { name: "Confirma el reparto" });
    await nextFrame();

    await user.tab();
    expect(dialog().getByRole("button", { name: "Confirmar reparto" })).toHaveFocus();
    await user.keyboard("{Enter}");
    await dialog().findByRole("heading", { name: "Reparto realizado correctamente." });
    await nextFrame();

    expect(dialog().getByRole("button", { name: "Cerrar" })).toHaveFocus();
  });

  it("després d'un error en confirmar, el focus torna a «Volver»", async () => {
    post.mockRejectedValue(new ApiError("Opportunity not found", 404, null));
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await dialog().findByRole("alert");
    await nextFrame();

    expect(dialog().getByRole("button", { name: "Volver" })).toHaveFocus();
  });
});

describe("Repartir fondos: resum i confirmació", () => {
  it("mostra l'oportunitat, l'import i els inversors; «Volver» conserva l'import sense repartir", async () => {
    const user = renderPage();
    await openDialog(user);

    await continueWith(user, "9300");

    expect(dialog().getByRole("heading", { name: "Confirma el reparto" })).toBeInTheDocument();
    expect(dialog().getByText("Revisa los datos antes de confirmar. El reparto no se puede deshacer.")).toBeInTheDocument();
    expect(dialog().getByText("Oportunidad").nextElementSibling).toHaveTextContent(POBLENOU.title);
    expect(dialog().getByText("Importe a repartir").nextElementSibling).toHaveTextContent("9.300,00 €");
    expect(dialog().getByText("Inversores").nextElementSibling).toHaveTextContent("37");
    // El repartiment no es pot desfer: el focus és a l'acció que no reparteix.
    expect(dialog().getByRole("button", { name: "Volver" })).toHaveFocus();

    await user.click(dialog().getByRole("button", { name: "Volver" }));

    expect(dialog().getByRole("heading", { name: "Repartir fondos" })).toBeInTheDocument();
    expect(amountField()).toHaveValue("9.300,00");
    expect(post).not.toHaveBeenCalled();
  });

  it("en confirmar, envia l'import en cèntims una sola vegada i mostra el resultat amb el saldo nou", async () => {
    const pending = deferred<unknown>();
    post.mockReturnValue(pending.promise as Promise<never>);
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    const sending = dialog().getByRole("button", { name: "Repartiendo…" });
    expect(sending).toBeDisabled();
    expect(dialog().getByRole("button", { name: "Volver" })).toBeDisabled();
    expect(dialog().queryByRole("button", { name: "Cerrar diálogo" })).not.toBeInTheDocument();
    await user.click(sending);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      "/opportunities/34/distributions",
      { amount_cents: 930_000, idempotency_key: expect.stringMatching(UUID_V4) },
      { skipSessionRedirect: true },
    );

    await pending.resolve(RESULT);

    expect(await dialog().findByRole("heading", { name: "Reparto realizado correctamente." })).toBeInTheDocument();
    expect(dialog().getByRole("status")).toHaveTextContent(
      "Has repartido 9.300,00 € entre 37 inversores. Tu saldo disponible ahora es de 16.165,00 €, incluidos los 465,00 € que te corresponden como inversor.",
    );
    expect(dialog().getByRole("button", { name: "Cerrar" })).toHaveFocus();
    expect(useWalletStore.getState().balance?.available_cents).toBe(1_616_500);
  });

  it("si l'entitat no hi ha invertit, el resultat no parla de la seva part", async () => {
    post.mockResolvedValue({ ...RESULT, promoter_share_cents: 0, wallet: wallet(1_570_000) });
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    expect(await dialog().findByRole("status")).toHaveTextContent(
      "Has repartido 9.300,00 € entre 37 inversores. Tu saldo disponible ahora es de 15.700,00 €.",
    );
    expect(dialog().getByRole("status")).not.toHaveTextContent("como inversor");
  });

  it("amb un sol inversor, el resultat parla en singular", async () => {
    post.mockResolvedValue({ ...RESULT, investors_count: 1, promoter_share_cents: 0, wallet: wallet(1_570_000) });
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    expect(await dialog().findByRole("status")).toHaveTextContent(
      "Has repartido 9.300,00 € entre 1 inversor. Tu saldo disponible ahora es de 15.700,00 €.",
    );
  });

  it("«Ver mi saldo» porta a «Mi saldo» i «Cerrar» torna a la llista", async () => {
    post.mockResolvedValue(RESULT);
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await dialog().findByRole("heading", { name: "Reparto realizado correctamente." });

    await user.click(dialog().getByRole("button", { name: "Cerrar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("article", { name: POBLENOU.title })).toBeInTheDocument();

    await user.click(within(screen.getByRole("article", { name: POBLENOU.title })).getByRole("button", { name: "Repartir fondos" }));
    await screen.findByRole("dialog", { name: "Repartir fondos" });
    await continueWith(user, "9300");
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await user.click(await dialog().findByRole("button", { name: "Ver mi saldo" }));

    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent("/my-balance");
  });
});

describe("Repartir fondos: clau d'idempotència", () => {
  it("un reintent després d'un error fa servir la mateixa clau", async () => {
    post.mockRejectedValueOnce(conflict("acquisition_not_completed")).mockResolvedValueOnce(RESULT);
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await dialog().findByRole("alert");
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    await dialog().findByRole("heading", { name: "Reparto realizado correctamente." });
    const [first, second] = sentKeys();
    expect(first).toMatch(UUID_V4);
    expect(second).toBe(first);
  });

  it("tornar enrere amb el mateix import conserva la clau; un import diferent en genera una altra", async () => {
    post.mockRejectedValue(conflict("acquisition_not_completed"));
    const user = renderPage();
    await openDialog(user);

    await continueWith(user, "9300");
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await dialog().findByRole("alert");
    await user.click(dialog().getByRole("button", { name: "Volver" }));
    await user.click(dialog().getByRole("button", { name: "Continuar" }));
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await dialog().findByRole("alert");
    await user.click(dialog().getByRole("button", { name: "Volver" }));
    await continueWith(user, "9000");
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await dialog().findByRole("alert");

    const [first, sameAmount, otherAmount] = sentKeys();
    expect(sameAmount).toBe(first);
    expect(otherAmount).toMatch(UUID_V4);
    expect(otherAmount).not.toBe(first);
  });

  it("cada obertura del diàleg és un repartiment nou amb una clau nova", async () => {
    post.mockResolvedValue(RESULT);
    const user = renderPage();

    for (let attempt = 0; attempt < 2; attempt++) {
      await openDialog(user);
      await continueWith(user, "9300");
      await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
      await user.click(await dialog().findByRole("button", { name: "Cerrar" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }

    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });

  it("si el backend diu que la clau ja s'ha fet servir, el reintent en porta una de nova", async () => {
    post.mockRejectedValueOnce(conflict("idempotency_key_reused")).mockResolvedValueOnce(RESULT);
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    expect(await dialog().findByRole("alert")).toHaveTextContent(DISTRIBUTION_ERRORS.failed);
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    await dialog().findByRole("heading", { name: "Reparto realizado correctamente." });
    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });
});

describe("Repartir fondos: errors en confirmar", () => {
  it("amb saldo insuficient no reparteix, ho explica i, en tornar, el camp ho indica amb el saldo actual", async () => {
    post.mockRejectedValue(conflict("insufficient_balance"));
    balances = [wallet(2_500_000), wallet(500_000)];
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    expect(await dialog().findByRole("alert")).toHaveTextContent(DISTRIBUTION_ERRORS.insufficient_balance);
    expect(dialog().getByText("No se ha hecho el reparto y no ha cambiado ningún saldo. Puedes indicar otro importe o ingresar fondos desde «Mi saldo».")).toBeInTheDocument();
    expect(dialog().queryByRole("button", { name: "Confirmar reparto" })).not.toBeInTheDocument();
    expect(dialog().getByRole("button", { name: "Ir a Mi saldo" })).toBeInTheDocument();
    expect(dialog().getByRole("button", { name: "Volver" })).toHaveFocus();
    await waitFor(() => expect(walletRequests()).toBe(2));

    await user.click(dialog().getByRole("button", { name: "Volver" }));

    expect(dialog().getByText("Saldo disponible").nextElementSibling).toHaveTextContent("5.000,00 €");
    expect(amountField()).toHaveValue("9.300,00");
    expect(amountField()).toHaveAccessibleDescription(DISTRIBUTION_ERRORS.insufficient_balance);
    expect(dialog().getByRole("link", { name: /Ingresar fondos en «Mi saldo»/ })).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Continuar" }));
    expect(amountField()).toHaveAccessibleDescription(DISTRIBUTION_ERRORS.insufficient_balance);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("si en tornar el saldo actualitzat ja hi arriba, el camp no mostra l'error", async () => {
    post.mockRejectedValue(conflict("insufficient_balance"));
    balances = [wallet(2_500_000), wallet(5_000_000)];
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await dialog().findByRole("alert");
    await waitFor(() => expect(walletRequests()).toBe(2));

    await user.click(dialog().getByRole("button", { name: "Volver" }));

    expect(dialog().getByText("Saldo disponible").nextElementSibling).toHaveTextContent("50.000,00 €");
    expect(amountField()).not.toHaveAttribute("aria-invalid", "true");
    expect(dialog().queryByText(DISTRIBUTION_ERRORS.insufficient_balance)).not.toBeInTheDocument();
  });

  it("«Ir a Mi saldo» porta a «Mi saldo»", async () => {
    post.mockRejectedValue(conflict("insufficient_balance"));
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    await user.click(await dialog().findByRole("button", { name: "Ir a Mi saldo" }));

    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent("/my-balance");
  });

  it.each([
    ["l'adquisició ja no està completada (409)", conflict("acquisition_not_completed")],
    ["l'oportunitat no és de l'entitat (404)", new ApiError("Opportunity not found", 404, null)],
    ["no té entitat promotora (403)", new ApiError("A promoting entity is required", 403, null)],
    // El backend desfà tot el repartiment abans de respondre un 500.
    ["falla el backend (500)", new ApiError("Internal Server Error", 500, null)],
  ])("si %s, mostra l'error genèric, es pot reintentar i en tancar es torna a llegir la llista", async (_, error) => {
    post.mockRejectedValue(error);
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    expect(await dialog().findByRole("alert")).toHaveTextContent(DISTRIBUTION_ERRORS.failed);
    expect(dialog().getByText("No se ha registrado ningún reparto ni ha cambiado ningún saldo.")).toBeInTheDocument();
    expect(dialog().getByRole("button", { name: "Confirmar reparto" })).toBeEnabled();
    expect(post).toHaveBeenCalledTimes(1);
    expect(listRequests()).toBe(1);

    await user.click(dialog().getByRole("button", { name: "Cerrar diálogo" }));

    await waitFor(() => expect(listRequests()).toBe(2));
  });

  it("en tancar després d'un error, el focus torna a «Repartir fondos» quan la llista torna", async () => {
    post.mockRejectedValue(new ApiError("Internal Server Error", 500, null));
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await dialog().findByRole("alert");

    await user.keyboard("{Escape}");

    await waitFor(() => expect(listRequests()).toBe(2));
    const article = await screen.findByRole("article", { name: POBLENOU.title });
    await waitFor(() => expect(within(article).getByRole("button", { name: "Repartir fondos" })).toHaveFocus());
  });

  it("si en tornar la llista ja no es pot repartir, el focus va al títol de l'oportunitat", async () => {
    post.mockRejectedValue(conflict("acquisition_not_completed"));
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await dialog().findByRole("alert");
    get.mockImplementation(async (url: string) => {
      if (url === "/me/opportunities") {
        return { ...LIST, opportunities: [BIOPACK, { ...POBLENOU, can_distribute: false }] };
      }
      if (url === "/promotingentity") return [];
      throw new Error(`Petició inesperada: ${url}`);
    });

    await user.click(dialog().getByRole("button", { name: "Cerrar diálogo" }));

    const article = await screen.findByRole("article", { name: POBLENOU.title });
    await waitFor(() => expect(within(article).getByRole("link", { name: POBLENOU.title })).toHaveFocus());
    expect(within(article).queryByRole("button", { name: "Repartir fondos" })).not.toBeInTheDocument();
  });

  it("un import que el backend rebutja (422) es corregeix al camp", async () => {
    post.mockRejectedValue(new ApiError("Unprocessable Entity", 422, { detail: [] }));
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    expect(await dialog().findByRole("heading", { name: "Repartir fondos" })).toBeInTheDocument();
    expect(amountField()).toHaveAccessibleDescription(DISTRIBUTION_ERRORS.invalid_amount);
  });
});

// Sense resposta (xarxa o 5xx) el backend pot haver repartit. Només es falsegen els setTimeout dels
// reintents, i avancen amb el rellotge real perquè Testing Library continuï funcionant.
describe("Repartir fondos: resposta perduda", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  const skipRetryWaits = () => act(() => vi.advanceTimersByTimeAsync(
    DISTRIBUTION_RETRY_DELAYS_MS.reduce((total, delay) => total + delay, 0),
  ));

  it("si es perd la resposta, ho torna a enviar amb la mateixa clau i mostra el repartiment fet", async () => {
    post.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(RESULT);
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    // Mentre espera el reintent, continua enviant i no mostra cap error.
    expect(dialog().getByRole("button", { name: "Repartiendo…" })).toBeDisabled();
    expect(dialog().queryByRole("alert")).not.toBeInTheDocument();
    await skipRetryWaits();

    expect(await dialog().findByRole("heading", { name: "Reparto realizado correctamente." })).toBeInTheDocument();
    const [first, retry] = sentKeys();
    expect(retry).toBe(first);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["un error de xarxa", new TypeError("Failed to fetch")],
    ["un 504", new ApiError("Gateway Timeout", 504, null)],
  ])("si continua sense resposta (%s), no afirma que no s'hagi repartit i el reintent fa servir la mateixa clau", async (_, error) => {
    post.mockRejectedValue(error);
    const user = renderPage();
    await openDialog(user);
    await continueWith(user, "9300");

    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));
    await skipRetryWaits();

    expect(await dialog().findByRole("alert")).toHaveTextContent(DISTRIBUTION_ERRORS.failed);
    expect(dialog().getByText("No hemos podido confirmar si el reparto se ha realizado. Puedes reintentarlo aquí sin riesgo de repetirlo. Si cierras, comprueba tu saldo antes de volver a repartir.")).toBeInTheDocument();
    expect(dialog().queryByText("No se ha registrado ningún reparto ni ha cambiado ningún saldo.")).not.toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1 + DISTRIBUTION_RETRY_DELAYS_MS.length);

    post.mockResolvedValueOnce(RESULT);
    await user.click(dialog().getByRole("button", { name: "Confirmar reparto" }));

    expect(await dialog().findByRole("heading", { name: "Reparto realizado correctamente." })).toBeInTheDocument();
    expect(new Set(sentKeys()).size).toBe(1);
  });
});
