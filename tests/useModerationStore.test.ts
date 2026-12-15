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
  REVIEW_APPROVED,
  REVIEW_CHANGED,
  REVIEW_DEADLINE_PASSED,
  REVIEW_FAILED,
  REVIEW_NOT_PENDING,
  REVIEW_REJECTED,
  useModerationStore,
} from "../src/store/useModerationStore";
import { BARRI_VELL, BIOPACK_REVIEW } from "./support/moderation";

vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const summary = { pending_review_count: 1, pending_acquisitions_count: 0, failed_campaigns_count: 0, activities: [] };
// Resum i indicador esperat. «Campañas fallidas» està oculta: les seves activitats no compten.
const pendingCases = [
  [{ ...summary, pending_review_count: 0 }, false],
  [{ ...summary, pending_review_count: 0, failed_campaigns_count: 2 }, false],
  [{ ...summary, pending_review_count: 0, pending_acquisitions_count: 1 }, true],
  [summary, true],
] as const;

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

  it.each(pendingCases)("l'indicador de «Mi espacio» segueix les activitats del panell (US07.1): %j", async (data, expected) => {
    useModerationStore.setState({ hasPending: !expected });
    get.mockResolvedValue(data);

    await useModerationStore.getState().fetchSummary();

    expect(useModerationStore.getState().hasPending).toBe(expected);
  });

  it("no desa les activitats de campanyes fallides, que el panell no mostra", async () => {
    const review = { opportunity_id: 7, title: "Piso en Girona", opportunity_type: "real_estate", activity_type: "pending_review" };
    const failed = { opportunity_id: 44, title: "Expansión de BioPack", opportunity_type: "equity", activity_type: "failed_campaign" };
    get.mockResolvedValue({ ...summary, failed_campaigns_count: 1, activities: [failed, review] });

    await useModerationStore.getState().fetchSummary();

    expect(useModerationStore.getState().summary?.activities).toEqual([review]);
  });
});

describe("useModerationStore: indicador del botó", () => {
  it.each(pendingCases)("consulta /moderation/summary i compta les activitats del panell: %j", async (data, expected) => {
    useModerationStore.setState({ hasPending: !expected });
    get.mockResolvedValue(data);

    await useModerationStore.getState().fetchPendingIndicator();

    expect(get).toHaveBeenCalledWith("/moderation/summary", expect.anything());
    expect(useModerationStore.getState().hasPending).toBe(expected);
  });

  it("no toca el resum del panell", async () => {
    get.mockResolvedValue(summary);

    await useModerationStore.getState().fetchPendingIndicator();

    expect(useModerationStore.getState()).toMatchObject({ status: "idle", summary: null });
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

describe("useModerationStore: oportunitats pendents de revisió (US07.1)", () => {
  const post = vi.mocked(fintechPost);
  const list = [BARRI_VELL, BIOPACK_REVIEW];
  const panel = {
    pending_review_count: 2, pending_acquisitions_count: 1, failed_campaigns_count: 0,
    activities: [
      { opportunity_id: 12, title: BARRI_VELL.title, opportunity_type: "real_estate" as const, activity_type: "pending_review" as const },
      { opportunity_id: 12, title: "Adquisició amb el mateix id", opportunity_type: "real_estate" as const, activity_type: "pending_acquisition" as const },
      { opportunity_id: 13, title: BIOPACK_REVIEW.title, opportunity_type: "equity" as const, activity_type: "pending_review" as const },
    ],
  };
  const conflict = (code: string) => new ApiError("Conflict", 409, { detail: "Conflict", code });

  beforeEach(() => useModerationStore.getState().resetReview());

  it("consulta /moderation/opportunities/pending i desa la llista", async () => {
    get.mockResolvedValue(list);

    await useModerationStore.getState().fetchReviews();

    expect(get).toHaveBeenCalledWith("/moderation/opportunities/pending", expect.anything());
    expect(useModerationStore.getState()).toMatchObject({ reviewsStatus: "success", reviews: list });
  });

  it.each([
    [new ApiError("Internal Server Error", 500, null), MODERATION_DATA_ERROR],
    [new ApiError("Moderator required", 403, null), MODERATION_FORBIDDEN],
    [new ApiError("Not authenticated", 401, null), ""],
  ])("si la llista falla (%s) la buida i desa «%s»", async (error, message) => {
    useModerationStore.setState({ reviews: list });
    get.mockRejectedValue(error);

    await useModerationStore.getState().fetchReviews();

    expect(useModerationStore.getState()).toMatchObject({ reviewsStatus: "error", reviewsError: message, reviews: [] });
  });

  it("la fitxa consultada actualitza la versió amb què es decidirà", async () => {
    useModerationStore.setState({ reviews: list });
    get.mockResolvedValue({ id: 12, type: "real_estate", version: 3 });

    await useModerationStore.getState().fetchDetail(12);

    expect(useModerationStore.getState().reviews).toEqual([{ ...BARRI_VELL, version: 3 }, BIOPACK_REVIEW]);
  });

  it.each([
    ["approve", REVIEW_APPROVED],
    ["reject", REVIEW_REJECTED],
  ] as const)("%s envia la versió i treu l'oportunitat de la llista i del panell", async (decision, message) => {
    post.mockResolvedValue({});
    useModerationStore.setState({ reviews: list, summary: panel });

    expect(await useModerationStore.getState().decideReview(BARRI_VELL, decision)).toBe(true);

    expect(post).toHaveBeenCalledWith(`/moderation/opportunities/12/${decision}`, { version: 1 }, { skipSessionRedirect: true });
    expect(useModerationStore.getState()).toMatchObject({
      reviews: [BIOPACK_REVIEW],
      decidingId: null,
      reviewResult: { kind: "success", message },
    });
    // Només surt la seva tasca de revisió: una adquisició amb el mateix id continua al panell.
    expect(useModerationStore.getState().summary).toEqual({
      ...panel, pending_review_count: 1, activities: [panel.activities[1], panel.activities[2]],
    });
  });

  it.each([
    ["not_pending", conflict("not_pending"), REVIEW_NOT_PENDING, [BIOPACK_REVIEW], false],
    ["opportunity_changed", conflict("opportunity_changed"), REVIEW_CHANGED, list, true],
    ["deadline_passed", conflict("deadline_passed"), REVIEW_DEADLINE_PASSED, list, false],
    ["un 409 sense codi", new ApiError("Conflict", 409, null), REVIEW_FAILED, list, false],
    ["un 404", new ApiError("Opportunity not found", 404, null), REVIEW_FAILED, list, true],
    ["un 500", new ApiError("Internal Server Error", 500, null), REVIEW_FAILED, list, false],
  ])("tradueix %s i decideix si torna a llegir la llista", async (_case, error, message, remaining, refetches) => {
    post.mockRejectedValue(error);
    get.mockReturnValue(new Promise(() => {}));
    useModerationStore.setState({ reviews: list });

    expect(await useModerationStore.getState().decideReview(BARRI_VELL, "approve")).toBe(false);

    expect(useModerationStore.getState()).toMatchObject({ decidingId: null, reviewResult: { kind: "error", message } });
    if (!refetches) expect(useModerationStore.getState().reviews).toEqual(remaining);
    expect(get).toHaveBeenCalledTimes(refetches ? 1 : 0);
  });

  it("amb la sessió caducada avisa SessionManager i no mostra cap resultat", async () => {
    post.mockRejectedValue(new ApiError("Not authenticated", 401, null));
    const expired = vi.fn();
    window.addEventListener("auth:session-expired", expired);
    try {
      await useModerationStore.getState().decideReview(BARRI_VELL, "reject");
      expect(expired).toHaveBeenCalledTimes(1);
      expect(useModerationStore.getState()).toMatchObject({ reviewResult: null, decidingId: null });
    } finally { window.removeEventListener("auth:session-expired", expired); }
  });

  it("si ja no és moderador (403), la pàgina deixa de ser accessible", async () => {
    post.mockRejectedValue(new ApiError("Moderator required", 403, null));

    await useModerationStore.getState().decideReview(BARRI_VELL, "approve");

    expect(useModerationStore.getState()).toMatchObject({ reviewsStatus: "error", reviewsError: MODERATION_FORBIDDEN, reviewResult: null });
  });

  it("no envia una segona decisió mentre la primera no ha respost", async () => {
    let finish!: (value: unknown) => void;
    post.mockReturnValueOnce(new Promise((done) => { finish = done; }));
    useModerationStore.setState({ reviews: list });

    const first = useModerationStore.getState().decideReview(BARRI_VELL, "approve");
    expect(await useModerationStore.getState().decideReview(BIOPACK_REVIEW, "reject")).toBe(false);
    finish({});

    expect(await first).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it.each(["success", "401", "409"])("descarta la resposta %s després de canviar de sessió", async (result) => {
    let resolve!: (value: unknown) => void;
    let reject!: (error: unknown) => void;
    post.mockReturnValue(new Promise((done, fail) => { resolve = done; reject = fail; }));
    useModerationStore.setState({ reviews: list });
    const expired = vi.fn();
    window.addEventListener("auth:session-expired", expired);
    try {
      const pending = useModerationStore.getState().decideReview(BARRI_VELL, "approve");
      useAuthStore.getState().clearSession();
      if (result === "success") resolve({});
      else reject(result === "401" ? new ApiError("Old response", 401, null) : conflict("not_pending"));
      expect(await pending).toBe(false);
      expect(expired).not.toHaveBeenCalled();
      expect(useModerationStore.getState()).toMatchObject({ reviews: list, reviewResult: null, decidingId: null });
    } finally { window.removeEventListener("auth:session-expired", expired); }
  });
});
