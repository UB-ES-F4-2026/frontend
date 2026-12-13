import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechGet, fintechPost } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import { DISTRIBUTION_ERRORS, DISTRIBUTION_RETRY_DELAYS_MS, useDistributionStore } from "../src/store/useDistributionStore";
import { useWalletStore } from "../src/store/useWalletStore";

vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const post = vi.mocked(fintechPost);
const store = () => useDistributionStore.getState();

const KEY = "6f1c2f0e-8f5b-4c62-9d0a-0d5c7a3f1b11";

// Resposta 201 de POST /api/opportunities/{id}/distributions (backend: DistributionResultRead).
const RESULT = {
  distribution: { id: 12, opportunity_id: 34, amount_cents: 930_000, created_at: "2026-12-13T16:00:00Z" },
  investors_count: 37,
  promoter_share_cents: 46_500,
  wallet: { available_cents: 1_616_500, committed_cents: 0, currency: "eur" },
};

const conflict = (code: string, detail: string) => new ApiError(detail, 409, { detail, code });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  store().reset();
  useDistributionStore.setState(useDistributionStore.getInitialState(), true);
  useWalletStore.getState().reset();
  useWalletStore.setState(useWalletStore.getInitialState(), true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const RETRY_WAIT = DISTRIBUTION_RETRY_DELAYS_MS.reduce((total, delay) => total + delay, 0);
const SENT = { amount_cents: 930_000, idempotency_key: KEY };
const sentBodies = () => post.mock.calls.map(([, body]) => body);

describe("distribute", () => {
  it("envia l'import en cèntims amb la clau a POST /opportunities/{id}/distributions", async () => {
    post.mockResolvedValue(RESULT);

    const outcome = await store().distribute(34, 930_000, KEY);

    expect(post).toHaveBeenCalledWith(
      "/opportunities/34/distributions",
      { amount_cents: 930_000, idempotency_key: KEY },
      { skipSessionRedirect: true },
    );
    expect(outcome).toEqual({
      amount_cents: 930_000,
      investors_count: 37,
      promoter_share_cents: 46_500,
      available_cents: 1_616_500,
    });
    expect(store()).toMatchObject({ status: "success", error: null, details: "" });
  });

  it("aplica el saldo de la resposta, que ja inclou la part de l'entitat com a inversora", async () => {
    post.mockResolvedValue(RESULT);

    await store().distribute(34, 930_000, KEY);

    expect(useWalletStore.getState()).toMatchObject({
      status: "success",
      balance: { available_cents: 1_616_500, committed_cents: 0, currency: "eur" },
    });
    expect(get).not.toHaveBeenCalled();
  });

  it("amb una resposta sense saldo vàlid, el repartiment s'ha fet i el saldo es torna a llegir", async () => {
    post.mockResolvedValue({ distribution: RESULT.distribution });
    get.mockResolvedValue({ available_cents: 1_616_500, committed_cents: 0, currency: "eur" });

    const outcome = await store().distribute(34, 930_000, KEY);

    expect(outcome).toEqual({ amount_cents: 930_000, investors_count: null, promoter_share_cents: 0, available_cents: null });
    expect(store().status).toBe("success");
    expect(get).toHaveBeenCalledWith("/me/wallet", expect.anything());
  });

  it("indica la càrrega i no reparteix dues vegades amb un doble clic", async () => {
    const pending = deferred<unknown>();
    post.mockReturnValue(pending.promise as Promise<never>);

    const first = store().distribute(34, 930_000, KEY);
    expect(store().status).toBe("loading");
    expect(await store().distribute(34, 930_000, KEY)).toBeNull();
    pending.resolve(RESULT);

    expect(await first).not.toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["el saldo ja no és suficient (409)", conflict("insufficient_balance", "Insufficient available balance"), "insufficient_balance", DISTRIBUTION_ERRORS.insufficient_balance],
    ["l'adquisició no està completada (409)", conflict("acquisition_not_completed", "Acquisition not completed"), "failed", DISTRIBUTION_ERRORS.failed],
    ["la clau ja s'ha fet servir amb un altre import (409)", conflict("idempotency_key_reused", "Idempotency key reused"), "key_reused", DISTRIBUTION_ERRORS.failed],
    ["un 409 sense codi", new ApiError("Conflict", 409, { detail: "Conflict" }), "failed", DISTRIBUTION_ERRORS.failed],
    ["l'import no és vàlid (422)", new ApiError("Unprocessable Entity", 422, { detail: [] }), "invalid_amount", DISTRIBUTION_ERRORS.invalid_amount],
    ["l'oportunitat és d'una altra entitat (404)", new ApiError("Opportunity not found", 404, null), "failed", DISTRIBUTION_ERRORS.failed],
    ["no té entitat promotora (403)", new ApiError("A promoting entity is required", 403, null), "failed", DISTRIBUTION_ERRORS.failed],
    // El backend desfà tot el repartiment abans de respondre un 500.
    ["falla el backend (500)", new ApiError("Internal Server Error", 500, null), "failed", DISTRIBUTION_ERRORS.failed],
    ["la sessió ha caducat (401)", new ApiError("Invalid or missing session", 401, null), "session_expired", ""],
  ])("si %s, no reparteix, ho explica i no ho torna a provar", async (_, error, kind, message) => {
    post.mockRejectedValue(error);
    get.mockResolvedValue({ available_cents: 500_000, committed_cents: 0, currency: "eur" });

    expect(await store().distribute(34, 930_000, KEY)).toBeNull();
    expect(store()).toMatchObject({ status: "error", error: kind, details: message });
    // El backend ha respost que no ha repartit: no cal tornar-ho a provar sol.
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("els textos són els de la història", () => {
    expect(DISTRIBUTION_ERRORS).toEqual({
      invalid_amount: "Introduce un importe válido.",
      insufficient_balance: "No tienes saldo disponible suficiente.",
      failed: "No se ha podido realizar el reparto. Inténtalo de nuevo.",
    });
  });

  it("amb saldo insuficient, torna a llegir el saldo perquè el formulari mostri l'actual", async () => {
    post.mockRejectedValue(conflict("insufficient_balance", "Insufficient available balance"));
    get.mockResolvedValue({ available_cents: 500_000, committed_cents: 0, currency: "eur" });

    await store().distribute(34, 930_000, KEY);

    await vi.waitFor(() => expect(useWalletStore.getState().balance?.available_cents).toBe(500_000));
    expect(get).toHaveBeenCalledWith("/me/wallet", expect.anything());
  });

  it("un error no toca el saldo que ja es mostrava", async () => {
    useWalletStore.getState().applyBalance({ available_cents: 2_500_000, committed_cents: 0, currency: "eur" });
    post.mockRejectedValue(new ApiError("Opportunity not found", 404, null));

    await store().distribute(34, 930_000, KEY);

    expect(useWalletStore.getState().balance?.available_cents).toBe(2_500_000);
    expect(get).not.toHaveBeenCalled();
  });

  it("després d'un error es pot tornar a provar amb la mateixa clau", async () => {
    post.mockRejectedValueOnce(conflict("acquisition_not_completed", "Acquisition not completed")).mockResolvedValueOnce(RESULT);

    expect(await store().distribute(34, 930_000, KEY)).toBeNull();
    expect(await store().distribute(34, 930_000, KEY)).not.toBeNull();
    expect(sentBodies()).toEqual([SENT, SENT]);
  });

  it("reset() treu l'error d'un intent anterior", async () => {
    post.mockRejectedValue(new ApiError("Opportunity not found", 404, null));
    await store().distribute(34, 930_000, KEY);

    store().reset();

    expect(store()).toMatchObject({ status: "idle", error: null, details: "" });
  });

  // Sense resposta del backend (xarxa, 502, 503 o 504) pot haver repartit i haver-se perdut la resposta.
  it.each([
    ["es perd la resposta (error de xarxa)", new TypeError("Failed to fetch")],
    ["el proxy no arriba al backend (502)", new ApiError("Bad Gateway", 502, null)],
    ["el backend no està disponible (503)", new ApiError("Service Unavailable", 503, null)],
    ["el backend no respon a temps (504)", new ApiError("Gateway Timeout", 504, null)],
  ])("si %s, ho torna a enviar amb la mateixa clau i retorna el repartiment", async (_, error) => {
    vi.useFakeTimers();
    post.mockRejectedValueOnce(error).mockResolvedValueOnce(RESULT);

    const distributing = store().distribute(34, 930_000, KEY);
    await vi.advanceTimersByTimeAsync(DISTRIBUTION_RETRY_DELAYS_MS[0] - 1);
    // Mentre espera, continua enviant: «Confirmar reparto» segueix desactivat.
    expect(store().status).toBe("loading");
    expect(post).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(await distributing).toMatchObject({ amount_cents: 930_000, available_cents: 1_616_500 });
    expect(store()).toMatchObject({ status: "success", error: null });
    expect(sentBodies()).toEqual([SENT, SENT]);
  });

  it("si després dels reintents encara no hi ha resposta, no afirma que no s'hagi repartit", async () => {
    vi.useFakeTimers();
    post.mockRejectedValue(new TypeError("Failed to fetch"));

    const distributing = store().distribute(34, 930_000, KEY);
    await vi.advanceTimersByTimeAsync(RETRY_WAIT);

    expect(await distributing).toBeNull();
    expect(store()).toMatchObject({ status: "error", error: "unconfirmed", details: DISTRIBUTION_ERRORS.failed });
    expect(sentBodies()).toEqual(Array(1 + DISTRIBUTION_RETRY_DELAYS_MS.length).fill(SENT));
    expect(get).not.toHaveBeenCalled();
  });

  it("un reintent que acaba en un error definitiu el mostra sense tornar-ho a provar", async () => {
    vi.useFakeTimers();
    post
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(conflict("insufficient_balance", "Insufficient available balance"));
    get.mockResolvedValue({ available_cents: 500_000, committed_cents: 0, currency: "eur" });

    const distributing = store().distribute(34, 930_000, KEY);
    await vi.advanceTimersByTimeAsync(RETRY_WAIT);

    expect(await distributing).toBeNull();
    expect(store().error).toBe("insufficient_balance");
    expect(post).toHaveBeenCalledTimes(2);
  });

  it.each(["reset", "session"])("després de %s durant l'espera, no ho torna a enviar", async (kind) => {
    vi.useFakeTimers();
    post.mockRejectedValue(new TypeError("Failed to fetch"));

    const distributing = store().distribute(34, 930_000, KEY);
    await vi.advanceTimersByTimeAsync(0);
    if (kind === "reset") store().reset();
    else useAuthStore.getState().clearSession();
    await vi.advanceTimersByTimeAsync(RETRY_WAIT);

    expect(await distributing).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
    expect(store()).toMatchObject({ status: "idle", error: null, details: "" });
  });

  it("el 401 notifica que la sessió ha caducat un cop desat l'estat", async () => {
    const expired = vi.fn(() => expect(store().error).toBe("session_expired"));
    window.addEventListener("auth:session-expired", expired);
    try {
      post.mockRejectedValue(new ApiError("Invalid or missing session", 401, null));

      expect(await store().distribute(34, 930_000, KEY)).toBeNull();
      expect(expired).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener("auth:session-expired", expired);
    }
  });

  it.each(["reset", "session"])("descarta una resposta tardana després de %s", async (kind) => {
    const pending = deferred<unknown>();
    post.mockReturnValue(pending.promise as Promise<never>);
    const distributing = store().distribute(34, 930_000, KEY);

    if (kind === "reset") store().reset();
    else useAuthStore.getState().clearSession();
    pending.resolve(RESULT);

    expect(await distributing).toBeNull();
    expect(store()).toMatchObject({ status: "idle", error: null, details: "" });
    // El saldo d'una altra obertura o sessió no s'aplica.
    expect(useWalletStore.getState().balance).toBeNull();
  });

  it("el 401 d'un repartiment d'una sessió anterior no tanca la sessió nova", async () => {
    const expired = vi.fn();
    window.addEventListener("auth:session-expired", expired);
    try {
      const pending = deferred<unknown>();
      post.mockReturnValue(pending.promise as Promise<never>);
      const distributing = store().distribute(34, 930_000, KEY);

      useAuthStore.getState().clearSession();
      pending.reject(new ApiError("Invalid or missing session", 401, null));

      expect(await distributing).toBeNull();
      expect(expired).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("auth:session-expired", expired);
    }
  });
});
