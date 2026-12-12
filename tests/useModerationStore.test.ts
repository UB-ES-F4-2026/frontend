import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechGet } from "../src/service/api";
import { MODERATION_DATA_ERROR, MODERATION_ERROR, MODERATION_FORBIDDEN, useModerationStore } from "../src/store/useModerationStore";

vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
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
