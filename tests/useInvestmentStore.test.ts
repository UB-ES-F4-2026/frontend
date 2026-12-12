import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechGet, fintechPost, SESSION_EXPIRED } from "../src/service/api";
import {
  INVESTMENTS_ERROR,
  RETIRE_ERROR,
  RETIRE_NOT_ALLOWED,
  useInvestmentStore,
  type Investment,
  type InvestmentOpportunity,
  type Investments,
} from "../src/store/useInvestmentStore";
import { useAuthStore } from "../src/store/useAuthStore";
import { useWalletStore } from "../src/store/useWalletStore";

// Conservem ApiError real, però cap test arriba a la xarxa.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const post = vi.mocked(fintechPost);

const investment = (
  overrides: Partial<Omit<Investment, "opportunity">>,
  opportunity: Partial<InvestmentOpportunity> = {},
): Investment => ({
  id: 1,
  amount_cents: 100_000,
  created_at: "2026-11-25T10:00:00Z",
  estimated_equity: null,
  can_retire: true,
  ...overrides,
  opportunity: {
    id: 7,
    title: "Piso en Girona",
    type: "real_estate",
    funding_status: "in_funding",
    target_amount_cents: 30_000_000,
    committed_cents: 21_600_000,
    deadline: "2027-01-15T22:59:00Z",
    is_public: true,
    ...opportunity,
  },
});

// Dues aportacions separades a «Piso en Girona» (500,00 € i 1.000,00 €) i una a BioPack.
const GIRONA_500 = investment({ id: 12, amount_cents: 50_000 });
const GIRONA_1000 = investment({ id: 11, amount_cents: 100_000 });
const BIOPACK = investment(
  { id: 10, amount_cents: 100_000 },
  { id: 44, title: "Expansión de BioPack", type: "equity", target_amount_cents: 50_000_000, committed_cents: 10_000_000 },
);
const LOADED: Investments = {
  summary: { total_committed_cents: 250_000, commitments_count: 3, in_funding_count: 3 },
  commitments: [GIRONA_500, GIRONA_1000, BIOPACK],
};

// Resposta del backend en retirar l'aportació de 500,00 € de «Piso en Girona».
const retired = (item: Investment, committedCents: number) => ({
  commitment: { id: item.id, opportunity_id: item.opportunity.id, amount_cents: item.amount_cents, retired_at: "2026-12-07T10:00:00Z" },
  opportunity: { id: item.opportunity.id, target_amount_cents: item.opportunity.target_amount_cents, committed_cents: committedCents },
  wallet: { available_cents: 100_000, committed_cents: 200_000, currency: "eur" },
});

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const loadList = (data: Investments = LOADED) => useInvestmentStore.setState({ status: "success", investments: data });

beforeEach(() => {
  vi.resetAllMocks();
  useInvestmentStore.setState(useInvestmentStore.getInitialState(), true);
  useWalletStore.setState(useWalletStore.getInitialState(), true);
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  // Els errors 404/409 refresquen la llista; per defecte la consulta no respon.
  get.mockReturnValue(new Promise(() => {}));
});

describe("useInvestmentStore.fetchInvestments", () => {
  it("carrega la llista i descarta una resposta anterior", async () => {
    const first = deferred<Investments>();
    get.mockReturnValueOnce(first.promise).mockResolvedValueOnce(LOADED);

    const stale = useInvestmentStore.getState().fetchInvestments();
    await useInvestmentStore.getState().fetchInvestments();
    first.resolve({ ...LOADED, commitments: [] });
    await stale;

    expect(useInvestmentStore.getState()).toMatchObject({ status: "success", investments: LOADED });
  });

  it("mostra l'error genèric, i cap missatge amb la sessió caducada", async () => {
    get.mockRejectedValueOnce(new ApiError("boom", 500, null));
    await useInvestmentStore.getState().fetchInvestments();
    expect(useInvestmentStore.getState()).toMatchObject({ status: "error", details: INVESTMENTS_ERROR, investments: null });

    get.mockRejectedValueOnce(new ApiError("unauthorized", 401, null));
    await useInvestmentStore.getState().fetchInvestments();
    expect(useInvestmentStore.getState()).toMatchObject({ status: "error", details: "" });
  });
});

describe("useInvestmentStore.retireCommitment", () => {
  it("envia la retirada de l'aportació concreta i marca la càrrega", async () => {
    loadList();
    const response = deferred<unknown>();
    post.mockReturnValueOnce(response.promise);

    const pending = useInvestmentStore.getState().retireCommitment(GIRONA_500);

    // El client no avisa d'un 401: ho decideix el store segons la sessió.
    expect(post).toHaveBeenCalledExactlyOnceWith("/opportunities/7/commitments/12/retire", undefined, { skipSessionRedirect: true });
    expect(useInvestmentStore.getState()).toMatchObject({ retireStatus: "loading", retireDetails: "" });
    response.resolve(retired(GIRONA_500, 21_550_000));
    await expect(pending).resolves.toEqual(GIRONA_500);
  });

  it("treu només l'aportació retirada i actualitza el resum, el progrés i el saldo", async () => {
    loadList();
    post.mockResolvedValueOnce(retired(GIRONA_500, 21_550_000));

    await useInvestmentStore.getState().retireCommitment(GIRONA_500);

    const state = useInvestmentStore.getState();
    expect(state).toMatchObject({ status: "success", retireStatus: "success", retireDetails: "" });
    expect(state.investments?.summary).toEqual({ total_committed_cents: 200_000, commitments_count: 2, in_funding_count: 2 });
    // L'aportació de 1.000,00 € a la mateixa oportunitat continua, amb el capital nou.
    expect(state.investments?.commitments.map((item) => item.id)).toEqual([11, 10]);
    expect(state.investments?.commitments[0].opportunity.committed_cents).toBe(21_550_000);
    // La d'una altra oportunitat no canvia.
    expect(state.investments?.commitments[1]).toEqual(BIOPACK);
    expect(useWalletStore.getState().balance).toEqual({ available_cents: 100_000, committed_cents: 200_000, currency: "eur" });
    expect(get).not.toHaveBeenCalled();
  });

  it("conserva les inversions completades a l’historial sense sumar-les al saldo reservat", async () => {
    const completed = investment(
      { id: 21, completed_at: "2026-12-08T10:00:00Z", amount_cents: 10_000, can_retire: false },
      { id: 8, funding_status: "funded" },
    );
    const active = investment({ id: 22, completed_at: null, amount_cents: 5_000 });
    loadList({
      commitments: [completed, active],
      summary: { total_committed_cents: 5_000, commitments_count: 2, in_funding_count: 1 },
    });
    post.mockResolvedValueOnce({
      ...retired(active, 0),
      wallet: { available_cents: 5_000, committed_cents: 0, currency: "eur" },
    });

    await useInvestmentStore.getState().retireCommitment(active);

    expect(useInvestmentStore.getState().investments).toEqual({
      commitments: [completed],
      summary: { total_committed_cents: 0, commitments_count: 1, in_funding_count: 0 },
    });
  });

  it("ignora un segon clic mentre la retirada és en curs", async () => {
    loadList();
    const response = deferred<unknown>();
    post.mockReturnValueOnce(response.promise);

    const first = useInvestmentStore.getState().retireCommitment(GIRONA_500);
    await expect(useInvestmentStore.getState().retireCommitment(GIRONA_500)).resolves.toBeNull();
    response.resolve(retired(GIRONA_500, 21_550_000));
    await first;

    expect(post).toHaveBeenCalledOnce();
    expect(useInvestmentStore.getState().investments?.summary.total_committed_cents).toBe(200_000);
  });

  it("una consulta de la llista anterior a la retirada no torna a mostrar l'aportació", async () => {
    loadList();
    const list = deferred<Investments>();
    get.mockReturnValueOnce(list.promise);
    post.mockResolvedValueOnce(retired(GIRONA_500, 21_550_000));

    const refresh = useInvestmentStore.getState().refreshInvestments();
    await useInvestmentStore.getState().retireCommitment(GIRONA_500);
    list.resolve(LOADED);
    await refresh;

    expect(useInvestmentStore.getState().investments?.commitments.map((item) => item.id)).toEqual([11, 10]);
  });

  it("una llista ja actualitzada abans de la resposta no descompta dues vegades l'aportació", async () => {
    // Dues aportacions de 50 € i 100 € a oportunitats diferents.
    const FIFTY = investment({ id: 21, amount_cents: 5_000 });
    const HUNDRED = investment({ id: 22, amount_cents: 10_000 }, { id: 8, title: "Local en Reus" });
    loadList({
      summary: { total_committed_cents: 15_000, commitments_count: 2, in_funding_count: 2 },
      commitments: [FIFTY, HUNDRED],
    });
    const response = deferred<unknown>();
    post.mockReturnValueOnce(response.promise);
    const afterRetirement: Investments = {
      summary: { total_committed_cents: 10_000, commitments_count: 1, in_funding_count: 1 },
      commitments: [HUNDRED],
    };
    get.mockResolvedValueOnce(afterRetirement);

    const pending = useInvestmentStore.getState().retireCommitment(FIFTY);
    // Es torna a «Mis inversiones»: el backend ja ha retirat l'aportació i la llista arriba primer.
    await useInvestmentStore.getState().fetchInvestments();
    response.resolve(retired(FIFTY, 21_595_000));
    await pending;

    expect(useInvestmentStore.getState().investments).toEqual(afterRetirement);
  });

  it.each([
    ["l'èxit", (response: ReturnType<typeof deferred<unknown>>) => response.resolve(retired(GIRONA_500, 21_550_000))],
    ["un 409", (response: ReturnType<typeof deferred<unknown>>) => response.reject(new ApiError("conflict", 409, null))],
  ])("%s d'una retirada del compte anterior no toca el saldo ni les inversions del compte nou", async (_, settle) => {
    // El compte A inicia la retirada.
    useAuthStore.setState({ active_account: { id: 1, email: "a@example.com", created_at: "2026-01-01T00:00:00Z" } });
    loadList();
    const response = deferred<unknown>();
    post.mockReturnValueOnce(response.promise);
    const pending = useInvestmentStore.getState().retireCommitment(GIRONA_500);

    // El compte B entra i carrega les seves dades.
    const accountB = { id: 2, email: "b@example.com", created_at: "2026-01-01T00:00:00Z" };
    const listB: Investments = {
      summary: { total_committed_cents: 100_000, commitments_count: 1, in_funding_count: 1 },
      commitments: [BIOPACK],
    };
    const walletB = { available_cents: 900_000, committed_cents: 100_000, currency: "eur" as const };
    post.mockResolvedValueOnce(accountB);
    await useAuthStore.getState().login({ email: accountB.email, password: "contrasenya" });
    get.mockResolvedValueOnce(listB).mockResolvedValueOnce(walletB);
    await useInvestmentStore.getState().fetchInvestments();
    await useWalletStore.getState().fetchBalance();

    // Arriba la resposta d'A.
    settle(response);
    await expect(pending).resolves.toBeNull();

    expect(useInvestmentStore.getState()).toMatchObject({
      status: "success",
      investments: listB,
      retireStatus: "idle",
      retireDetails: "",
    });
    expect(useWalletStore.getState()).toMatchObject({ status: "success", balance: walletB });
    // Cap consulta més enllà de les de B.
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("amb una resposta incompleta torna a llegir la llista", async () => {
    loadList();
    post.mockResolvedValueOnce({ wallet: null });
    get.mockResolvedValueOnce({ ...LOADED, commitments: [GIRONA_1000, BIOPACK] });

    await expect(useInvestmentStore.getState().retireCommitment(GIRONA_500)).resolves.toEqual(GIRONA_500);

    expect(get).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(useInvestmentStore.getState().investments?.commitments).toHaveLength(2));
    expect(useInvestmentStore.getState().retireStatus).toBe("success");
  });

  it.each([
    [409, "Commitment can no longer be retired"],
    [409, "Commitment already retired"],
    [409, "Initial contribution cannot be retired"],
    [404, "Commitment not found"],
  ])("un %i «%s» avisa que ja no es pot retirar i refresca la llista sense canviar res", async (status, detail) => {
    loadList();
    useWalletStore.setState({ status: "success", balance: { available_cents: 50_000, committed_cents: 250_000, currency: "eur" } });
    post.mockRejectedValueOnce(new ApiError(detail, status, { detail }));
    get.mockResolvedValueOnce({ ...LOADED, commitments: LOADED.commitments.map((item) => ({ ...item, can_retire: false })) });

    await expect(useInvestmentStore.getState().retireCommitment(GIRONA_500)).resolves.toBeNull();

    expect(useInvestmentStore.getState()).toMatchObject({ retireStatus: "error", retireDetails: RETIRE_NOT_ALLOWED });
    expect(useInvestmentStore.getState().investments?.summary).toEqual(LOADED.summary);
    expect(useWalletStore.getState().balance?.available_cents).toBe(50_000);
    // La llista es torna a llegir sense passar per la càrrega.
    expect(useInvestmentStore.getState().status).toBe("success");
    await vi.waitFor(() => expect(useInvestmentStore.getState().investments?.commitments[0].can_retire).toBe(false));
  });

  it.each([
    ["un 500", new ApiError("boom", 500, null)],
    ["un error de xarxa", new TypeError("Failed to fetch")],
  ])("%s mostra l'error genèric sense canviar la llista ni el saldo", async (_, error) => {
    loadList();
    post.mockRejectedValueOnce(error);

    await expect(useInvestmentStore.getState().retireCommitment(GIRONA_500)).resolves.toBeNull();

    expect(useInvestmentStore.getState()).toMatchObject({ retireStatus: "error", retireDetails: RETIRE_ERROR, investments: LOADED });
    expect(useWalletStore.getState().balance).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  describe("un 401", () => {
    const expired = vi.fn();
    beforeEach(() => window.addEventListener(SESSION_EXPIRED, expired));
    afterEach(() => window.removeEventListener(SESSION_EXPIRED, expired));

    it("de la sessió actual avisa que ha caducat, sense cap missatge", async () => {
      loadList();
      post.mockRejectedValueOnce(new ApiError("unauthorized", 401, null));

      await useInvestmentStore.getState().retireCommitment(GIRONA_500);

      expect(useInvestmentStore.getState()).toMatchObject({ retireStatus: "error", retireDetails: "" });
      expect(expired).toHaveBeenCalledOnce();
    });

    it("d'una sessió anterior no tanca la sessió actual", async () => {
      loadList();
      const response = deferred<unknown>();
      post.mockReturnValueOnce(response.promise);
      const pending = useInvestmentStore.getState().retireCommitment(GIRONA_500);

      // Entra un altre compte abans que arribi la resposta.
      post.mockResolvedValueOnce({ id: 2, email: "b@example.com", created_at: "2026-01-01T00:00:00Z" });
      await useAuthStore.getState().login({ email: "b@example.com", password: "contrasenya" });
      response.reject(new ApiError("unauthorized", 401, null));
      await expect(pending).resolves.toBeNull();

      expect(expired).not.toHaveBeenCalled();
      expect(useAuthStore.getState().active_account?.id).toBe(2);
      expect(useInvestmentStore.getState()).toMatchObject({ retireStatus: "idle", retireDetails: "" });
    });
  });

  it("després d'un error es pot tornar a intentar", async () => {
    loadList();
    post.mockRejectedValueOnce(new ApiError("boom", 500, null)).mockResolvedValueOnce(retired(GIRONA_500, 21_550_000));

    await useInvestmentStore.getState().retireCommitment(GIRONA_500);
    await useInvestmentStore.getState().retireCommitment(GIRONA_500);

    expect(post).toHaveBeenCalledTimes(2);
    expect(useInvestmentStore.getState()).toMatchObject({ retireStatus: "success", retireDetails: "" });
  });

  it("resetRetirement descarta l'error i la resposta d'una retirada en curs, però la retirada s'aplica", async () => {
    loadList();
    const response = deferred<unknown>();
    post.mockReturnValueOnce(response.promise);

    const pending = useInvestmentStore.getState().retireCommitment(GIRONA_500);
    useInvestmentStore.getState().resetRetirement();
    response.resolve(retired(GIRONA_500, 21_550_000));
    await pending;

    // El backend ja l'ha retirada: la llista i el saldo ho reflecteixen, però el diàleg ja no hi és.
    expect(useInvestmentStore.getState()).toMatchObject({ retireStatus: "idle", retireDetails: "" });
    expect(useInvestmentStore.getState().investments?.commitments).toHaveLength(2);
    expect(useWalletStore.getState().balance?.available_cents).toBe(100_000);
  });
});

describe("useInvestmentStore.refreshInvestments", () => {
  it("no fa res si la llista no s'ha carregat", async () => {
    await useInvestmentStore.getState().refreshInvestments();
    expect(get).not.toHaveBeenCalled();
  });

  it("si falla, conserva la llista que es mostra", async () => {
    loadList();
    get.mockRejectedValueOnce(new ApiError("boom", 500, null));

    await useInvestmentStore.getState().refreshInvestments();

    expect(useInvestmentStore.getState()).toMatchObject({ status: "success", details: "", investments: LOADED });
  });
});
