import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechGet, fintechPost } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import {
  ACQUISITION_ALREADY_COMPLETED,
  ACQUISITION_COMPLETED,
  ACQUISITION_FAILED,
  MODERATION_DATA_ERROR,
  MODERATION_ERROR,
  MODERATION_FORBIDDEN,
  useModerationStore,
} from "../src/store/useModerationStore";

vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const summary = { pending_review_count: 1, pending_acquisitions_count: 0, failed_campaigns_count: 0, activities: [] };

beforeEach(() => {
  vi.resetAllMocks();
  useModerationStore.setState(useModerationStore.getInitialState(), true);
});

describe("useModerationStore: resum del panell", () => {
  it("consulta /moderation/summary i desa el resum", async () => {
    get.mockResolvedValue(summary);

    await useModerationStore.getState().fetchSummary();

    expect(get).toHaveBeenCalledWith("/moderation/summary", expect.anything());
    expect(useModerationStore.getState()).toMatchObject({ status: "success", summary, error: "" });
  });

  it.each([
    [new ApiError("Internal Server Error", 500, null), MODERATION_ERROR],
    [new TypeError("Failed to fetch"), MODERATION_ERROR],
    [new ApiError("Moderator required", 403, null), MODERATION_FORBIDDEN],
    [new ApiError("Not authenticated", 401, null), ""],
  ])("si falla (%s), no deixa cap resum i desa «%s»", async (error, message) => {
    useModerationStore.setState({ summary });
    get.mockRejectedValue(error);

    await useModerationStore.getState().fetchSummary();

    expect(useModerationStore.getState()).toMatchObject({ status: "error", summary: null, error: message });
  });

  it("descarta la resposta d'una consulta substituïda per una altra", async () => {
    let resolveFirst!: (value: unknown) => void;
    get.mockReturnValueOnce(new Promise((done) => { resolveFirst = done; }));
    get.mockResolvedValueOnce({ ...summary, pending_review_count: 5 });

    const first = useModerationStore.getState().fetchSummary();
    await useModerationStore.getState().fetchSummary();
    resolveFirst(summary);
    await first;

    expect(useModerationStore.getState().summary?.pending_review_count).toBe(5);
  });
});

describe("useModerationStore: indicador del botó", () => {
  it.each([
    [{ has_pending_moderation: true }, true],
    [{ has_pending_moderation: false }, false],
    [{}, false],
  ])("amb /auth/me = %j l'indicador és %s", async (me, expected) => {
    get.mockResolvedValue(me);

    await useModerationStore.getState().fetchPendingIndicator();

    expect(get).toHaveBeenCalledWith("/auth/me", expect.anything());
    expect(useModerationStore.getState().hasPending).toBe(expected);
  });

  it("si falla, no mostra l'indicador", async () => {
    useModerationStore.setState({ hasPending: true });
    get.mockRejectedValue(new Error("network"));

    await useModerationStore.getState().fetchPendingIndicator();

    expect(useModerationStore.getState().hasPending).toBe(false);
  });
});

describe("useModerationStore: adquisicions pendents (US07.2)", () => {
  it("consulta /moderation/acquisitions i desa la llista", async () => {
    const list = [{ id: 8, title: "Local", type: "real_estate", target_amount_cents: 100, committed_cents: 100 }];
    get.mockResolvedValue(list);

    await useModerationStore.getState().fetchAcquisitions();

    expect(get).toHaveBeenCalledWith("/moderation/acquisitions", expect.anything());
    expect(useModerationStore.getState()).toMatchObject({ acquisitionsStatus: "success", acquisitions: list });
  });

  it.each([
    [new ApiError("Internal Server Error", 500, null), MODERATION_DATA_ERROR],
    [new ApiError("Moderator required", 403, null), MODERATION_FORBIDDEN],
    [new ApiError("Not authenticated", 401, null), ""],
  ])("si falla (%s) buida la llista i desa «%s»", async (error, message) => {
    get.mockRejectedValue(error);

    await useModerationStore.getState().fetchAcquisitions();

    expect(useModerationStore.getState()).toMatchObject({ acquisitionsStatus: "error", acquisitionsError: message, acquisitions: [] });
  });

  it("el detall es llegeix de la ruta de moderació i, en tancar, una resposta tardana no torna a obrir res", async () => {
    let resolve!: (value: unknown) => void;
    get.mockReturnValue(new Promise((done) => { resolve = done; }));

    const pending = useModerationStore.getState().fetchDetail(8);
    expect(get).toHaveBeenCalledWith("/moderation/opportunities/8", expect.anything());
    useModerationStore.getState().closeDetail();
    resolve({ id: 8, type: "real_estate" });
    await pending;

    expect(useModerationStore.getState()).toMatchObject({ detailStatus: "idle", detail: null });
  });
});

describe("useModerationStore: completar una adquisició (US07.2)", () => {
  const list = [
    { id: 7, title: "Piso", type: "real_estate" as const, target_amount_cents: 100, committed_cents: 100 },
    { id: 44, title: "BioPack", type: "equity" as const, target_amount_cents: 100, committed_cents: 100 },
  ];

  it("envia la confirmació de l'operació externa i treu l'adquisició de la llista", async () => {
    vi.mocked(fintechPost).mockResolvedValue({});
    useModerationStore.setState({ acquisitions: list });

    expect(await useModerationStore.getState().completeAcquisition(7)).toBe(true);

    expect(fintechPost).toHaveBeenCalledWith("/moderation/acquisitions/7/complete", { external_operation_confirmed: true }, { skipSessionRedirect: true });
    expect(useModerationStore.getState()).toMatchObject({
      acquisitions: [list[1]],
      completingId: null,
      completion: { kind: "success", message: ACQUISITION_COMPLETED },
    });
  });

  it.each([
    [new ApiError("Acquisition already completed", 409, null), ACQUISITION_ALREADY_COMPLETED, [list[1]]],
    [new ApiError("Inconsistent acquisition commitments", 409, null), ACQUISITION_FAILED, list],
    [new ApiError("Internal Server Error", 500, null), ACQUISITION_FAILED, list],
  ])("tradueix l'error %s", async (error, message, remaining) => {
    vi.mocked(fintechPost).mockRejectedValue(error);
    useModerationStore.setState({ acquisitions: list });

    expect(await useModerationStore.getState().completeAcquisition(7)).toBe(false);

    expect(useModerationStore.getState()).toMatchObject({
      acquisitions: remaining,
      completingId: null,
      completion: { kind: "error", message },
    });
  });

  it("amb la sessió caducada no mostra cap resultat", async () => {
    vi.mocked(fintechPost).mockRejectedValue(new ApiError("Not authenticated", 401, null));

    await useModerationStore.getState().completeAcquisition(7);

    expect(useModerationStore.getState().completion).toBeNull();
  });

  it.each(["success", "401", "403", "500"])("descarta la resposta %s després de canviar de sessió", async (result) => {
    let resolve!: (value: unknown) => void;
    let reject!: (error: unknown) => void;
    vi.mocked(fintechPost).mockReturnValue(new Promise((done, fail) => { resolve = done; reject = fail; }));
    useModerationStore.setState({ acquisitions: list });
    const expired = vi.fn();
    window.addEventListener("auth:session-expired", expired);
    try {
      const pending = useModerationStore.getState().completeAcquisition(7);
      useAuthStore.getState().clearSession();
      if (result === "success") resolve({});
      else reject(new ApiError("Old response", Number(result), null));
      expect(await pending).toBe(false);
      expect(expired).not.toHaveBeenCalled();
      expect(useModerationStore.getState()).toMatchObject({ acquisitions: list, completion: null, completingId: null });
    } finally { window.removeEventListener("auth:session-expired", expired); }
  });

  it("una resposta després de sortir no substitueix ni desbloqueja una compleció nova", async () => {
    let finishOld!: (value: unknown) => void;
    let finishNew!: (value: unknown) => void;
    vi.mocked(fintechPost)
      .mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }))
      .mockReturnValueOnce(new Promise((resolve) => { finishNew = resolve; }));
    useModerationStore.setState({ acquisitions: list });
    const old = useModerationStore.getState().completeAcquisition(7);
    useModerationStore.getState().resetCompletion();
    const current = useModerationStore.getState().completeAcquisition(44);
    finishOld({});
    expect(await old).toBe(false);
    expect(useModerationStore.getState()).toMatchObject({ completingId: 44, completion: null, acquisitions: list });
    finishNew({});
    expect(await current).toBe(true);
    expect(useModerationStore.getState().acquisitions).toEqual([list[0]]);
  });
});
