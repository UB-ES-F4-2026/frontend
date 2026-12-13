import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechGet, SESSION_EXPIRED } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import { DISTRIBUTION_HISTORY_ERROR, useDistributionHistoryStore } from "../src/store/useDistributionHistoryStore";

vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const store = () => useDistributionHistoryStore.getState();
const history = (id = 34) => store().histories[id];

// Resposta de GET /api/me/opportunities/{id}/distributions (backend: list[DistributionRead]).
const NEWEST = { id: 13, opportunity_id: 34, amount_cents: 250_000, created_at: "2026-12-20T09:30:00Z" };
const OLDEST = { id: 12, opportunity_id: 34, amount_cents: 930_000, created_at: "2026-12-13T16:00:00Z" };
const row = ({ id, amount_cents, created_at }: typeof NEWEST) => ({ id, amount_cents, created_at });

const deferred = () => {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<unknown>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};

const onExpired = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useDistributionHistoryStore.setState(useDistributionHistoryStore.getInitialState(), true);
  window.addEventListener(SESSION_EXPIRED, onExpired);
});
afterEach(() => window.removeEventListener(SESSION_EXPIRED, onExpired));

describe("fetchHistory", () => {
  it("llegeix l'historial de l'oportunitat i en conserva l'ordre", async () => {
    get.mockResolvedValue([NEWEST, OLDEST]);

    const request = store().fetchHistory(34);
    expect(history()).toEqual({ status: "loading", details: "", distributions: [] });
    await request;

    expect(get).toHaveBeenCalledExactlyOnceWith("/me/opportunities/34/distributions", expect.anything());
    expect(history()).toEqual({ status: "success", details: "", distributions: [row(NEWEST), row(OLDEST)] });
  });

  it("sense repartiments, la llista és buida", async () => {
    get.mockResolvedValue([]);
    await store().fetchHistory(34);
    expect(history()).toEqual({ status: "success", details: "", distributions: [] });
  });

  it.each([
    ["no és una llista", { distributions: [] }],
    ["un element nul", [NEWEST, null]],
    ["import amb decimals", [{ ...NEWEST, amount_cents: 10.5 }]],
    ["import 0", [{ ...NEWEST, amount_cents: 0 }]],
    ["sense identificador", [{ ...NEWEST, id: undefined }]],
    ["data no vàlida", [{ ...NEWEST, created_at: "ahir" }]],
  ])("una resposta no vàlida (%s) és un error, no un total incomplet", async (_, data) => {
    get.mockResolvedValue(data);
    await store().fetchHistory(34);
    expect(history()).toEqual({ status: "error", details: DISTRIBUTION_HISTORY_ERROR, distributions: [] });
  });

  it.each([
    ["404", new ApiError("Opportunity not found", 404, null)],
    ["500", new ApiError("Error", 500, null)],
    ["xarxa", new TypeError("Failed to fetch")],
  ])("un error (%s) deixa el missatge i no toca l'historial d'una altra oportunitat", async (_, error) => {
    get.mockImplementation(async (url) => {
      if (url === "/me/opportunities/35/distributions") return [OLDEST];
      throw error;
    });

    await Promise.all([store().fetchHistory(34), store().fetchHistory(35)]);

    expect(history(34)).toEqual({ status: "error", details: DISTRIBUTION_HISTORY_ERROR, distributions: [] });
    expect(history(35).distributions).toEqual([row(OLDEST)]);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("un 401 avisa que la sessió ha caducat, sense missatge", async () => {
    get.mockRejectedValue(new ApiError("Invalid or missing session", 401, null));
    await store().fetchHistory(34);
    expect(history().details).toBe("");
    expect(onExpired).toHaveBeenCalledOnce();
  });

  it("una resposta anterior que arriba tard no tapa la nova", async () => {
    const stale = deferred();
    get.mockReturnValueOnce(stale.promise).mockResolvedValueOnce([NEWEST, OLDEST]);

    const first = store().fetchHistory(34);
    await store().fetchHistory(34);
    stale.resolve([OLDEST]);
    await first;

    expect(history().distributions).toEqual([row(NEWEST), row(OLDEST)]);
  });

  it("un 401 d'una sessió anterior no tanca la nova", async () => {
    const pending = deferred();
    get.mockReturnValue(pending.promise);

    const request = store().fetchHistory(34);
    useAuthStore.getState().clearSession();
    pending.reject(new ApiError("Invalid or missing session", 401, null));
    await request;

    expect(onExpired).not.toHaveBeenCalled();
  });
});

describe("refreshHistory i discardHistory", () => {
  it("només torna a llegir l'historial d'una targeta que es mostra", async () => {
    get.mockResolvedValue([OLDEST]);
    store().refreshHistory(34);
    expect(get).not.toHaveBeenCalled();

    await store().fetchHistory(34);
    store().refreshHistory(34);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("en descartar-lo, esborra les dades i la resposta pendent no les recupera", async () => {
    const pending = deferred();
    get.mockReturnValue(pending.promise);

    const request = store().fetchHistory(34);
    store().discardHistory(34);
    pending.resolve([OLDEST]);
    await request;

    expect(store().histories).toEqual({});
  });
});
