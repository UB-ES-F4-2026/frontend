import { useAuthStore } from "../src/store/useAuthStore";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechGet, fintechPatch, fintechPost } from "../src/service/api";
import {
  EDIT_ERRORS,
  EDIT_FORBIDDEN,
  EDIT_LOAD_ERROR,
  EDIT_NOT_FOUND,
  useOpportunityEditStore,
} from "../src/store/useOpportunityEditStore";
import { INSUFFICIENT_FUNDS_MESSAGE } from "../src/pages/opportunities/dialogs/contributionAmount";

vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPatch: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const patch = vi.mocked(fintechPatch);
const post = vi.mocked(fintechPost);
const store = () => useOpportunityEditStore.getState();

// Resposta de GET /api/me/opportunities/{id} (backend: PromoterOpportunityEditRead).
const response = (overrides: Record<string, unknown> = {}) => ({
  id: 31,
  type: "real_estate",
  status: "draft",
  funding_status: "pending_review",
  title: "Construcción de bloque de pisos en Vilassar de Mar",
  description: "Construcción de un bloque de viviendas.",
  location: { municipality: "Vilassar de Mar", province: "Barcelona", country: "España" },
  target_amount_cents: 100_000_000,
  committed_cents: 10_000_000,
  minimum_contribution_cents: 50_000,
  deadline: "2027-01-31T22:59:00Z",
  initial_contribution_cents: 10_000_000,
  real_estate: {
    purpose: "construction",
    intended_use: "sale",
    asset_type: "residential",
    surface_m2: "1250.50",
    planned_housing_units: 12,
    estimated_works_end: null,
    estimated_rental_start: null,
    public_latitude: null,
    public_longitude: null,
  },
  business: null,
  // Desordenades: el formulari les mostra per posició.
  images: [
    { id: 6, content_type: "image/png", position: 1, url: "/api/opportunities/31/images/6" },
    { id: 5, content_type: "image/png", position: 0, url: "/api/opportunities/31/images/5" },
  ],
  date_published: null,
  can_manage: true,
  ...overrides,
});

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

beforeEach(() => {
  vi.resetAllMocks();
  useOpportunityEditStore.setState(useOpportunityEditStore.getInitialState(), true);
  // Mòduls sense estat pendent d'una prova anterior.
  store().reset();
});

describe("fetchOpportunity", () => {
  it("demana les dades de l'oportunitat pròpia i les deixa preparades per al formulari", async () => {
    get.mockResolvedValue(response());

    const opportunity = await store().fetchOpportunity(31);

    expect(get).toHaveBeenCalledWith("/me/opportunities/31", { signal: expect.any(AbortSignal) });
    expect(store().status).toBe("success");
    expect(store().opportunity).toEqual(opportunity);
    expect(opportunity).toMatchObject({
      id: 31,
      type: "real_estate",
      minimum_contribution_cents: 50_000,
      initial_contribution_cents: 10_000_000,
      real_estate: { asset_type: "residential", surface_m2: "1250.50" },
      can_manage: true,
    });
    expect(opportunity?.images.map((image) => image.id)).toEqual([5, 6]);
  });

  it("indica la càrrega mentre espera la resposta", () => {
    get.mockReturnValue(new Promise(() => {}));
    void store().fetchOpportunity(31);

    expect(store().status).toBe("loading");
  });

  it("no repeteix la consulta de la mateixa oportunitat mentre es carrega", async () => {
    const pending = deferred<unknown>();
    get.mockReturnValue(pending.promise);

    void store().fetchOpportunity(31);
    expect(await store().fetchOpportunity(31)).toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each([
    [404, "not_found", EDIT_NOT_FOUND],
    [403, "error", EDIT_FORBIDDEN],
    // SessionManager porta al login: la pàgina no ha de mostrar cap missatge.
    [401, "error", ""],
    [500, "error", EDIT_LOAD_ERROR],
  ])("un %i deixa l'estat «%s»", async (code, status, details) => {
    get.mockRejectedValue(new ApiError("Error", code, null));

    expect(await store().fetchOpportunity(31)).toBeNull();
    expect(store()).toMatchObject({ status, details, opportunity: null });
  });

  it.each([
    ["d'una altra oportunitat", { id: 32 }],
    ["sense saber si es pot editar", { can_manage: undefined }],
    ["sense les dades del tipus", { real_estate: null }],
    ["amb una imatge sense adreça", { images: [{ id: 5, position: 0 }] }],
    ["amb imports negatius", { target_amount_cents: -1 }],
  ])("una resposta %s és un error", async (_, overrides) => {
    get.mockResolvedValue(response(overrides));

    await store().fetchOpportunity(31);

    expect(store()).toMatchObject({ status: "error", details: EDIT_LOAD_ERROR, opportunity: null });
  });

  it("una empresarial porta les dades de l'empresa", async () => {
    get.mockResolvedValue(response({
      id: 40,
      type: "equity",
      real_estate: null,
      business: { sector: "technology", phase: "growth", pre_investment_valuation_cents: 135_000_000, equity_offered: "6.90" },
      minimum_contribution_cents: null,
      initial_contribution_cents: null,
    }));

    const opportunity = await store().fetchOpportunity(40);

    expect(opportunity).toMatchObject({
      type: "equity",
      real_estate: null,
      business: { sector: "technology", pre_investment_valuation_cents: 135_000_000 },
      minimum_contribution_cents: null,
      initial_contribution_cents: null,
    });
  });

  it("descarta la resposta d'una consulta substituïda per una altra oportunitat", async () => {
    const first = deferred<unknown>();
    get.mockReturnValueOnce(first.promise).mockResolvedValueOnce(response({ id: 32 }));

    const stale = store().fetchOpportunity(31);
    await store().fetchOpportunity(32);
    first.resolve(response());

    expect(await stale).toBeNull();
    expect(store().opportunity?.id).toBe(32);
  });

  it("reset() descarta la consulta pendent i n'avorta la petició", async () => {
    const pending = deferred<unknown>();
    get.mockReturnValue(pending.promise);

    const result = store().fetchOpportunity(31);
    const signal = get.mock.calls[0][1]?.signal;
    store().reset();
    pending.resolve(response());

    expect(await result).toBeNull();
    expect(signal?.aborted).toBe(true);
    expect(store()).toMatchObject({ status: "idle", opportunity: null });
  });
});

describe("saveOpportunity", () => {
  it("envia els canvis i les imatges noves en multipart a PATCH /opportunities/{id}", async () => {
    patch.mockResolvedValue(response({ title: "Bloque en Vilassar" }));
    const first = new File(["a"], "a.png", { type: "image/png" });
    const second = new File(["b"], "b.webp", { type: "image/webp" });

    const saved = await store().saveOpportunity(31, { title: "Bloque en Vilassar", image_ids: [6] }, [first, second]);

    expect(saved).toBe(true);
    expect(patch).toHaveBeenCalledWith("/opportunities/31", expect.any(FormData), { skipSessionRedirect: true });
    const body = patch.mock.calls[0][1] as FormData;
    expect(JSON.parse(body.get("metadata") as string)).toEqual({ title: "Bloque en Vilassar", image_ids: [6] });
    expect(body.getAll("images")).toEqual([first, second]);
    expect(store()).toMatchObject({ saveStatus: "success", saveDetails: "" });
    expect(store().opportunity?.title).toBe("Bloque en Vilassar");
  });

  it("sense imatges noves només envia les dades", async () => {
    patch.mockResolvedValue(response());

    await store().saveOpportunity(31, { initial_contribution_cents: null }, []);

    const body = patch.mock.calls[0][1] as FormData;
    expect(JSON.parse(body.get("metadata") as string)).toEqual({ initial_contribution_cents: null });
    expect(body.has("images")).toBe(false);
  });

  it("no desa dues vegades amb un doble clic", async () => {
    const pending = deferred<unknown>();
    patch.mockReturnValue(pending.promise);

    const first = store().saveOpportunity(31, { title: "A" }, []);
    expect(store().saveStatus).toBe("loading");
    expect(await store().saveOpportunity(31, { title: "A" }, [])).toBe(false);
    pending.resolve(response());

    expect(await first).toBe(true);
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["ja té aportacions d'altres comptes (409)", new ApiError("Opportunity can no longer be modified", 409, null), EDIT_ERRORS.not_manageable],
    ["ja no és de l'entitat (404)", new ApiError("Opportunity not found", 404, null), EDIT_ERRORS.not_manageable],
    ["el saldo no arriba per a la nova aportació (409)", new ApiError("Insufficient available balance", 409, null), INSUFFICIENT_FUNDS_MESSAGE],
    ["una imatge no és vàlida (422)", new ApiError("Unsupported image format", 422, null), EDIT_ERRORS.invalid_image],
    ["l'objectiu no cobreix el capital compromès (422)", new ApiError("Target amount cannot be below the committed capital", 422, null), EDIT_ERRORS.target_below_committed],
    ["una altra validació falla (422)", new ApiError("Value error", 422, null), EDIT_ERRORS.save],
    ["falla el servidor (500)", new ApiError("Internal Server Error", 500, null), EDIT_ERRORS.save],
    ["falla la xarxa", new TypeError("Failed to fetch"), EDIT_ERRORS.save],
    ["no té entitat promotora (403)", new ApiError("A promoting entity is required", 403, null), EDIT_ERRORS.forbidden],
    ["la sessió ha caducat (401)", new ApiError("Invalid or missing session", 401, null), ""],
  ])("si %s, no desa i ho explica", async (_, error, message) => {
    patch.mockRejectedValue(error);

    expect(await store().saveOpportunity(31, { title: "A" }, [])).toBe(false);
    expect(store()).toMatchObject({ saveStatus: "error", saveDetails: message });
  });

  it("els textos de l'edició són els de la història", () => {
    expect(EDIT_ERRORS.not_manageable).toBe("Esta oportunidad ya no se puede modificar o cancelar.");
    expect(EDIT_ERRORS.save).toBe("No se han podido guardar los cambios. Inténtalo de nuevo.");
  });

  it("resetSave() treu l'error d'un desament anterior", async () => {
    patch.mockRejectedValue(new ApiError("Internal Server Error", 500, null));
    await store().saveOpportunity(31, { title: "A" }, []);

    store().resetSave();

    expect(store()).toMatchObject({ saveStatus: "idle", saveDetails: "" });
  });
});

 it.each(["reset", "session"])("descarta un desament tardà després de %s", async (kind) => {
   const pending = deferred<unknown>(); patch.mockReturnValue(pending.promise);
   const saving = store().saveOpportunity(31, { title: "A" }, []);
   if (kind === "reset") store().reset(); else useAuthStore.getState().clearSession();
   pending.resolve(response({ title: "Dades antigues" }));
   expect(await saving).toBe(false);
   expect(store().opportunity?.title).not.toBe("Dades antigues");
 });

 it("el 401 d'un desament anterior no tanca la sessió nova", async () => {
   const expired = vi.fn(); window.addEventListener("auth:session-expired", expired);
   try {
     const pending = deferred<unknown>(); patch.mockReturnValue(pending.promise);
     const saving = store().saveOpportunity(31, { title: "A" }, []);
     useAuthStore.getState().clearSession();
     pending.reject(new ApiError("Expired", 401, null));
     expect(await saving).toBe(false); expect(expired).not.toHaveBeenCalled();
   } finally { window.removeEventListener("auth:session-expired", expired); }
 });

describe("cancelOpportunity", () => {
  it("demana la cancel·lació a POST /opportunities/{id}/cancel, sense cos", async () => {
    post.mockResolvedValue(response({ funding_status: "closed", can_manage: false }));

    expect(await store().cancelOpportunity(31)).toBe(true);

    expect(post).toHaveBeenCalledWith("/opportunities/31/cancel", undefined, { skipSessionRedirect: true });
    expect(store()).toMatchObject({ cancelStatus: "success", cancelDetails: "" });
  });

  it("indica la càrrega i no cancel·la dues vegades amb un doble clic", async () => {
    const pending = deferred<unknown>();
    post.mockReturnValue(pending.promise);

    const first = store().cancelOpportunity(31);
    expect(store().cancelStatus).toBe("loading");
    expect(await store().cancelOpportunity(31)).toBe(false);
    pending.resolve(response());

    expect(await first).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["té aportacions d'altres comptes o ja està cancel·lada (409)", new ApiError("Opportunity can no longer be modified", 409, null), EDIT_ERRORS.not_manageable],
    ["ja no és de l'entitat (404)", new ApiError("Opportunity not found", 404, null), EDIT_ERRORS.not_manageable],
    ["falla el servidor (500)", new ApiError("Internal Server Error", 500, null), EDIT_ERRORS.cancel],
    ["falla la xarxa", new TypeError("Failed to fetch"), EDIT_ERRORS.cancel],
    ["no té entitat promotora (403)", new ApiError("A promoting entity is required", 403, null), EDIT_ERRORS.cancel],
    ["la sessió ha caducat (401)", new ApiError("Invalid or missing session", 401, null), ""],
  ])("si %s, no cancel·la i ho explica", async (_, error, message) => {
    post.mockRejectedValue(error);

    expect(await store().cancelOpportunity(31)).toBe(false);
    expect(store()).toMatchObject({ cancelStatus: "error", cancelDetails: message });
  });

  it("els textos de la cancel·lació són els de la història", () => {
    expect(EDIT_ERRORS.cancel).toBe("No se ha podido cancelar la oportunidad. Inténtalo de nuevo.");
    expect(EDIT_ERRORS.not_manageable).toBe("Esta oportunidad ya no se puede modificar o cancelar.");
  });

  it("després d'un error es pot tornar a provar", async () => {
    post.mockRejectedValueOnce(new ApiError("Internal Server Error", 500, null)).mockResolvedValueOnce(response());

    expect(await store().cancelOpportunity(31)).toBe(false);
    expect(await store().cancelOpportunity(31)).toBe(true);
    expect(store()).toMatchObject({ cancelStatus: "success", cancelDetails: "" });
  });

  it("resetCancel() treu l'error d'un intent anterior", async () => {
    post.mockRejectedValue(new ApiError("Internal Server Error", 500, null));
    await store().cancelOpportunity(31);

    store().resetCancel();

    expect(store()).toMatchObject({ cancelStatus: "idle", cancelDetails: "" });
  });

  it("el 401 notifica que la sessió ha caducat un cop desat l'estat", async () => {
    const expired = vi.fn(() => expect(store().cancelStatus).toBe("error"));
    window.addEventListener("auth:session-expired", expired);
    try {
      post.mockRejectedValue(new ApiError("Invalid or missing session", 401, null));

      expect(await store().cancelOpportunity(31)).toBe(false);
      expect(expired).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener("auth:session-expired", expired);
    }
  });

  it.each(["resetCancel", "reset", "session"])("descarta una resposta tardana després de %s", async (kind) => {
    const pending = deferred<unknown>();
    post.mockReturnValue(pending.promise);
    const cancelling = store().cancelOpportunity(31);

    if (kind === "resetCancel") store().resetCancel();
    else if (kind === "reset") store().reset();
    else useAuthStore.getState().clearSession();
    pending.reject(new ApiError("Internal Server Error", 500, null));

    expect(await cancelling).toBe(false);
    expect(store()).toMatchObject({ cancelStatus: "idle", cancelDetails: "" });
  });
});
