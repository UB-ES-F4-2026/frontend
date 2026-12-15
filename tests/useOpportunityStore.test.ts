import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechDel, fintechGet, fintechPost, fintechPut, SESSION_EXPIRED } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import {
  SAVE_ERRORS,
  useOpportunityStore,
  type BusinessOpportunityGetResponse,
  type CommitmentResult,
  type RealEstateOpportunityGetResponse,
} from "../src/store/useOpportunityStore";
import { useWalletStore } from "../src/store/useWalletStore";

// Conservem ApiError real, però cap test arriba a la xarxa.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
  fintechPut: vi.fn(),
  fintechDel: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const post = vi.mocked(fintechPost);

// Només els camps que fa servir el compromís; la resta no hi intervé.
const detail = {
  id: 7,
  title: "Piso en Girona",
  target_amount_cents: 72_000_00,
  committed_cents: 45_000_00,
  minimum_contribution_cents: 100_00,
} as RealEstateOpportunityGetResponse;

const startingBalance = { available_cents: 250_00, committed_cents: 0, currency: "eur" as const };

const result = (overrides: Partial<CommitmentResult> = {}): CommitmentResult => ({
  commitment: { id: 1, opportunity_id: 7, amount_cents: 100_00, created_at: "2026-11-20T10:00:00Z" },
  opportunity: { id: 7, target_amount_cents: 72_000_00, committed_cents: 45_100_00 },
  wallet: { available_cents: 150_00, committed_cents: 100_00, currency: "eur" },
  ...overrides,
});

beforeEach(() => {
  vi.resetAllMocks();
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useOpportunityStore.setState({ detailStatus: "success", detailId: 7, realEstateOpportunity: detail });
  useWalletStore.getState().reset();
  useWalletStore.setState({ status: "success", balance: startingBalance });
});

describe("useOpportunityStore: comprometre una aportació", () => {
  it("envia l'import en cèntims i actualitza el capital de l'oportunitat i el saldo", async () => {
    post.mockResolvedValue(result());
    const outcome = await useOpportunityStore.getState().commitContribution(7, 100_00);

    expect(post).toHaveBeenCalledExactlyOnceWith("/opportunities/7/commitments", { amount_cents: 100_00 });
    expect(outcome).toEqual({ amount_cents: 100_00, available_cents: 150_00, estimated_equity: null });
    expect(useOpportunityStore.getState()).toMatchObject({
      commitStatus: "success",
      commitError: null,
      realEstateOpportunity: { ...detail, committed_cents: 45_100_00 },
    });
    expect(useWalletStore.getState().balance).toEqual({ available_cents: 150_00, committed_cents: 100_00, currency: "eur" });
    expect(get).not.toHaveBeenCalled();
  });

  it("no toca el detall d'una altra oportunitat", async () => {
    post.mockResolvedValue(result({ opportunity: { id: 8, target_amount_cents: 1_000_00, committed_cents: 100_00 } }));
    await useOpportunityStore.getState().commitContribution(8, 100_00);
    expect(useOpportunityStore.getState().realEstateOpportunity).toBe(detail);
  });

  it("si la resposta no porta el capital nou, torna a llegir el detall", async () => {
    post.mockResolvedValue(result({ opportunity: undefined as never }));
    get.mockReturnValue(new Promise(() => {}));
    const outcome = await useOpportunityStore.getState().commitContribution(7, 100_00);
    expect(outcome).toEqual({ amount_cents: 100_00, available_cents: 150_00, estimated_equity: null });
    expect(get).toHaveBeenCalledWith("/opportunities/7", expect.anything());
  });

  it("retorna el saldo com a desconegut si la resposta no porta un saldo vàlid", async () => {
    post.mockResolvedValue(result({ wallet: { available_cents: -1 } }));
    expect(await useOpportunityStore.getState().commitContribution(7, 100_00)).toEqual({
      amount_cents: 100_00,
      available_cents: null,
      estimated_equity: null,
    });
    expect(useWalletStore.getState().balance).toEqual(startingBalance);
  });

  it("no envia una segona aportació mentre la primera està en curs", async () => {
    let resolve!: (value: CommitmentResult) => void;
    post.mockReturnValue(new Promise((done) => { resolve = done; }));
    const pending = useOpportunityStore.getState().commitContribution(7, 100_00);
    expect(useOpportunityStore.getState().commitStatus).toBe("loading");
    expect(await useOpportunityStore.getState().commitContribution(7, 100_00)).toBeNull();
    expect(post).toHaveBeenCalledOnce();
    resolve(result());
    await pending;
    expect(useOpportunityStore.getState().commitStatus).toBe("success");
  });

  it.each([
    ["409 saldo insuficient", new ApiError("Insufficient funds", 409, null), "insufficient_funds", "No tienes saldo suficiente para esta aportación."],
    ["409 ja no admet", new ApiError("Opportunity no longer accepts this contribution", 409, null), "not_accepted", "Esta oportunidad ya no admite esta aportación."],
    ["401 sessió caducada", new ApiError("Invalid or missing session", 401, null), "session_expired", ""],
    ["404 no disponible", new ApiError("Opportunity not available", 404, null), "not_available", "Esta oportunidad ya no está disponible."],
    ["422 per sota del mínim", new ApiError("Amount below the minimum contribution", 422, null), "below_minimum", "El importe es inferior a la aportación mínima."],
    ["422 amb llista d'errors", new ApiError("HTTP Error 422", 422, { detail: [{ loc: ["body", "amount_cents"], msg: "Input should be a valid integer" }] }), "invalid_amount", "Introduce un importe válido, por ejemplo 100,00."],
    ["409 amb un altre text", new ApiError("Conflict", 409, null), "not_accepted", "Esta oportunidad ya no admite esta aportación."],
    ["500", new ApiError("Server error", 500, null), "unexpected", "No se ha podido comprometer la aportación. Inténtalo de nuevo."],
    ["xarxa", new TypeError("Failed to fetch"), "unexpected", "No se ha podido comprometer la aportación. Inténtalo de nuevo."],
  ])("davant un error %s no canvia ni el saldo ni el capital compromès", async (_label, error, kind, message) => {
    post.mockRejectedValue(error);
    expect(await useOpportunityStore.getState().commitContribution(7, 100_00)).toBeNull();
    expect(useOpportunityStore.getState()).toMatchObject({
      commitStatus: "error",
      commitError: kind,
      commitDetails: message,
      realEstateOpportunity: detail,
    });
    expect(useWalletStore.getState().balance).toEqual(startingBalance);
  });

  it("refreshRealEstateOpportunity actualitza el detall sense passar per «loading»", async () => {
    let resolve!: (value: unknown) => void;
    get.mockReturnValue(new Promise((done) => { resolve = done; }));
    const pending = useOpportunityStore.getState().refreshRealEstateOpportunity(7);
    expect(useOpportunityStore.getState()).toMatchObject({ detailStatus: "success", realEstateOpportunity: detail });
    resolve({ ...detail, committed_cents: 72_000_00 });
    await pending;
    expect(get).toHaveBeenCalledWith("/opportunities/7", expect.anything());
    expect(useOpportunityStore.getState().realEstateOpportunity?.committed_cents).toBe(72_000_00);
  });

  it("refreshRealEstateOpportunity conserva el detall si la consulta falla", async () => {
    get.mockRejectedValue(new TypeError("Failed to fetch"));
    await useOpportunityStore.getState().refreshRealEstateOpportunity(7);
    expect(useOpportunityStore.getState()).toMatchObject({ detailStatus: "success", realEstateOpportunity: detail });
  });

  it("refreshRealEstateOpportunity no toca un detall que ja no es mostra", async () => {
    await useOpportunityStore.getState().refreshRealEstateOpportunity(8);
    expect(get).not.toHaveBeenCalled();

    let resolve!: (value: unknown) => void;
    get.mockReturnValue(new Promise((done) => { resolve = done; }));
    const pending = useOpportunityStore.getState().refreshRealEstateOpportunity(7);
    // Mentrestant l'usuari obre una altra oportunitat.
    useOpportunityStore.setState({ detailId: 9, realEstateOpportunity: null, detailStatus: "loading" });
    resolve({ ...detail, committed_cents: 72_000_00 });
    await pending;
    expect(useOpportunityStore.getState()).toMatchObject({ detailId: 9, realEstateOpportunity: null });
  });

  it("resetCommitment deixa l'estat del compromís com al principi", async () => {
    post.mockRejectedValue(new TypeError("Failed to fetch"));
    await useOpportunityStore.getState().commitContribution(7, 100_00);
    useOpportunityStore.getState().resetCommitment();
    expect(useOpportunityStore.getState()).toMatchObject({ commitStatus: "idle", commitError: null, commitDetails: "" });
  });
});

describe("useOpportunityStore: detall empresarial", () => {
  // Només els camps que el store tracta; la resta no hi intervé.
  const business = {
    id: 44,
    type: "equity",
    title: "Expansión de BioPack",
  } as BusinessOpportunityGetResponse;

  it("passa per «loading» i desa el detall quan la consulta va bé", async () => {
    let resolve!: (value: unknown) => void;
    get.mockReturnValue(new Promise((done) => { resolve = done; }));
    const pending = useOpportunityStore.getState().fetchBusinessOpportunity(44);
    expect(useOpportunityStore.getState()).toMatchObject({
      detailStatus: "loading",
      detailId: 44,
      businessOpportunity: null,
    });

    resolve(business);
    await pending;
    expect(get).toHaveBeenCalledWith("/opportunities/44", expect.anything());
    expect(useOpportunityStore.getState()).toMatchObject({ detailStatus: "success", businessOpportunity: business });
  });

  it("desa el missatge d'error si la consulta falla", async () => {
    get.mockRejectedValue(new ApiError("Oportunidad no disponible", 404, null));
    await useOpportunityStore.getState().fetchBusinessOpportunity(44);
    expect(useOpportunityStore.getState()).toMatchObject({
      detailStatus: "error",
      detailDetails: "Oportunidad no disponible (HTTP 404)",
      businessOpportunity: null,
    });
  });

  it("descarta la resposta d'una consulta substituïda per una altra", async () => {
    let resolveFirst!: (value: unknown) => void;
    get.mockReturnValueOnce(new Promise((done) => { resolveFirst = done; }));
    get.mockResolvedValueOnce({ ...business, id: 45 });

    const first = useOpportunityStore.getState().fetchBusinessOpportunity(44);
    await useOpportunityStore.getState().fetchBusinessOpportunity(45);
    resolveFirst(business);
    await first;

    expect(useOpportunityStore.getState()).toMatchObject({ detailId: 45, businessOpportunity: { id: 45 } });
  });
});

describe("useOpportunityStore: llistat del catàleg", () => {
  it("envia la cerca i el tipus d'actiu i desa el llistat", async () => {
    const listed = [{ id: 4, type: "equity", title: "Cervecera artesana en Girona" }];
    get.mockResolvedValue(listed);

    await useOpportunityStore.getState().fetchOpportunities("girona", "equity");

    expect(get).toHaveBeenCalledWith(
      "/opportunities",
      expect.objectContaining({ params: { name: "girona", type: "equity" } }),
    );
    expect(useOpportunityStore.getState()).toMatchObject({ status: "success", opportunities: listed });
  });

  it("amb «Todos» passa el tipus com a null, que buildUrl omet de la petició", async () => {
    get.mockResolvedValue([]);

    await useOpportunityStore.getState().fetchOpportunities("girona", null);

    expect(get).toHaveBeenCalledWith(
      "/opportunities",
      expect.objectContaining({ params: { name: "girona", type: null } }),
    );
  });

  it("desa el missatge d'error i buida el llistat si la consulta falla", async () => {
    useOpportunityStore.setState({ opportunities: [{ id: 1 } as never] });
    get.mockRejectedValue(new ApiError("Internal Server Error", 500, null));

    await useOpportunityStore.getState().fetchOpportunities("", "real_estate");

    expect(useOpportunityStore.getState()).toMatchObject({
      status: "error",
      details: "Internal Server Error (HTTP 500)",
      opportunities: [],
    });
  });
});

describe("useOpportunityStore: comprometre una inversió empresarial (US03.1.2)", () => {
  // Escenari dels mockups: 184.500,00 € compromesos d'un objectiu de 300.000,00 €.
  const business = {
    id: 44,
    type: "equity",
    title: "Expansión de BioPack",
    target_amount_cents: 300_000_00,
    committed_cents: 184_500_00,
    minimum_contribution_cents: 250_00,
    business: { pre_investment_valuation_cents: 2_700_000_00 },
  } as BusinessOpportunityGetResponse;

  const investment = (overrides: Partial<CommitmentResult> = {}): CommitmentResult => ({
    commitment: {
      id: 2,
      opportunity_id: 44,
      amount_cents: 1_000_00,
      created_at: "2026-11-20T10:00:00Z",
      estimated_equity: "0.03333333333333333333333333333",
    },
    opportunity: { id: 44, target_amount_cents: 300_000_00, committed_cents: 185_500_00 },
    wallet: { available_cents: 500_00, committed_cents: 1_000_00, currency: "eur" },
    ...overrides,
  });

  beforeEach(() => {
    useOpportunityStore.setState({ detailId: 44, realEstateOpportunity: null, businessOpportunity: business });
    useWalletStore.setState({ status: "success", balance: { available_cents: 1_500_00, committed_cents: 0, currency: "eur" } });
  });

  it("actualitza el capital del detall empresarial i retorna la participació estimada del backend", async () => {
    post.mockResolvedValue(investment());
    const outcome = await useOpportunityStore.getState().commitContribution(44, 1_000_00, "equity");

    expect(post).toHaveBeenCalledExactlyOnceWith("/opportunities/44/commitments", { amount_cents: 1_000_00 });
    expect(outcome?.available_cents).toBe(500_00);
    expect(outcome?.estimated_equity).toBeCloseTo(0.0333333, 6);
    expect(useOpportunityStore.getState().businessOpportunity).toEqual({ ...business, committed_cents: 185_500_00 });
    expect(useWalletStore.getState().balance).toEqual({ available_cents: 500_00, committed_cents: 1_000_00, currency: "eur" });
  });

  it("si la resposta no porta una participació vàlida, la retorna com a desconeguda", async () => {
    post.mockResolvedValue(investment({ commitment: { ...investment().commitment, estimated_equity: "n/a" } }));
    const outcome = await useOpportunityStore.getState().commitContribution(44, 1_000_00, "equity");
    expect(outcome?.estimated_equity).toBeNull();
  });

  it("si la resposta no porta el capital nou, torna a llegir el detall empresarial", async () => {
    post.mockResolvedValue(investment({ opportunity: undefined as never }));
    get.mockReturnValue(new Promise(() => {}));
    await useOpportunityStore.getState().commitContribution(44, 1_000_00, "equity");
    expect(get).toHaveBeenCalledWith("/opportunities/44", expect.anything());
  });

  it.each([
    ["409 saldo insuficient", new ApiError("Insufficient funds", 409, null), "No tienes saldo suficiente para esta inversión."],
    ["409 ja no admet", new ApiError("Opportunity no longer accepts this contribution", 409, null), "Esta oportunidad ya no admite esta inversión."],
    ["500", new ApiError("Server error", 500, null), "No se ha podido comprometer la inversión. Inténtalo de nuevo."],
  ])("davant un error %s parla d'«inversión» i no canvia res", async (_label, error, message) => {
    post.mockRejectedValue(error);
    expect(await useOpportunityStore.getState().commitContribution(44, 1_000_00, "equity")).toBeNull();
    expect(useOpportunityStore.getState()).toMatchObject({ commitStatus: "error", commitDetails: message, businessOpportunity: business });
    expect(useWalletStore.getState().balance?.available_cents).toBe(1_500_00);
  });

  it("refreshBusinessOpportunity actualitza el detall empresarial sense passar per «loading»", async () => {
    useOpportunityStore.setState({ detailStatus: "success" });
    get.mockResolvedValue({ ...business, committed_cents: 300_000_00 });
    await useOpportunityStore.getState().refreshBusinessOpportunity(44);
    expect(useOpportunityStore.getState()).toMatchObject({
      detailStatus: "success",
      businessOpportunity: { committed_cents: 300_000_00 },
    });
  });

  it("refreshBusinessOpportunity no toca res si no es mostra aquell detall", async () => {
    useOpportunityStore.setState({ detailStatus: "success", detailId: 45 });
    await useOpportunityStore.getState().refreshBusinessOpportunity(44);
    expect(get).not.toHaveBeenCalled();
  });
});

describe("useOpportunityStore: detall immobiliari", () => {
  it("descarta la resposta d'una consulta substituïda per una de més recent", async () => {
    let resolveFirst!: (value: RealEstateOpportunityGetResponse) => void;
    let resolveSecond!: (value: RealEstateOpportunityGetResponse) => void;
    get
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
      .mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve; }));

    const firstRequest = useOpportunityStore.getState().fetchRealEstateOpportunity(1);
    const secondRequest = useOpportunityStore.getState().fetchRealEstateOpportunity(2);
    const secondDetail = { ...detail, id: 2 };
    resolveSecond(secondDetail);
    await secondRequest;
    resolveFirst({ ...detail, id: 1 });
    await firstRequest;

    expect(useOpportunityStore.getState()).toMatchObject({
      detailStatus: "success",
      detailId: 2,
      realEstateOpportunity: secondDetail,
    });
  });
});

describe("useOpportunityStore: crear una oportunitat", () => {
  const metadata = {
    type: "real_estate" as const,
    title: "Local comercial en Sabadell",
    description: "Adquisición y reforma de un local.",
    location: { municipality: "Sabadell", province: "Barcelona", country: "España" },
    target_amount_cents: 15_000_000,
    minimum_contribution_cents: 10_000,
    deadline: "2099-01-31T22:59:00.000Z",
    initial_contribution_cents: 500_000,
  };
  const images = [
    new File(["a"], "portada.png", { type: "image/png" }),
    new File(["b"], "segona.jpg", { type: "image/jpeg" }),
  ];

  it("envia les dades com a «metadata» i les imatges en ordre, en un formulari multipart", async () => {
    post.mockResolvedValue({ id: 99 });

    const created = await useOpportunityStore.getState().createOpportunity(metadata, images);

    expect(created).toEqual({ id: 99 });
    const [url, body] = post.mock.calls[0];
    expect(url).toBe("/opportunities");
    expect(body).toBeInstanceOf(FormData);
    expect(JSON.parse((body as FormData).get("metadata") as string)).toEqual(metadata);
    expect((body as FormData).getAll("images").map((file) => (file as File).name)).toEqual(["portada.png", "segona.jpg"]);
    expect(useOpportunityStore.getState()).toMatchObject({ createStatus: "success", createDetails: "" });
  });

  it("no envia una segona petició mentre la primera està en curs", async () => {
    let resolve!: (value: unknown) => void;
    post.mockReturnValue(new Promise((done) => { resolve = done; }));

    const first = useOpportunityStore.getState().createOpportunity(metadata, images);
    expect(await useOpportunityStore.getState().createOpportunity(metadata, images)).toBeNull();
    resolve({ id: 99 });
    await first;

    expect(post).toHaveBeenCalledOnce();
  });

  it.each([
    [new ApiError("Insufficient available balance", 409, null), "No tienes saldo suficiente para esta aportación."],
    [new ApiError("Initial contribution could not be reserved", 409, null), "No se ha podido reservar tu aportación inicial. Inténtalo de nuevo."],
    [new ApiError("A promoting entity is required to create opportunities", 403, null), "Necesitas una entidad promotora para crear oportunidades."],
    [new ApiError("Image exceeds the maximum size", 422, null), "Alguna imagen no es válida. Usa imágenes JPG, PNG o WebP de hasta 5 MB."],
    [new ApiError("HTTP Error 422", 422, { detail: [] }), "Algún dato de la oportunidad no es válido. Revísalo y vuelve a enviarla."],
    [new ApiError("Not authenticated", 401, null), ""],
    [new ApiError("Internal Server Error", 500, null), "No se ha podido enviar la oportunidad. Inténtalo de nuevo."],
    [new TypeError("Failed to fetch"), "No se ha podido enviar la oportunidad. Inténtalo de nuevo."],
  ])("tradueix l'error %s a un missatge per a l'usuari", async (error, message) => {
    post.mockRejectedValue(error);

    expect(await useOpportunityStore.getState().createOpportunity(metadata, images)).toBeNull();
    expect(useOpportunityStore.getState()).toMatchObject({ createStatus: "error", createDetails: message });
  });

  it("resetCreation deixa l'enviament com al principi", async () => {
    post.mockRejectedValue(new ApiError("Internal Server Error", 500, null));
    await useOpportunityStore.getState().createOpportunity(metadata, images);

    useOpportunityStore.getState().resetCreation();

    expect(useOpportunityStore.getState()).toMatchObject({ createStatus: "idle", createDetails: "" });
  });
});

describe("useOpportunityStore: marcador «Guardar» (US02.4)", () => {
  it("en guardar actualitza alhora el catàleg i el detall obert de la mateixa oportunitat", async () => {
    vi.mocked(fintechPut).mockResolvedValue(undefined);
    useOpportunityStore.setState({
      opportunities: [{ id: 7, saved: false } as never, { id: 8, saved: false } as never],
      realEstateOpportunity: { ...detail, saved: false },
    });

    expect(await useOpportunityStore.getState().toggleSaved(7, true)).toBe(true);

    expect(fintechPut).toHaveBeenCalledWith("/opportunities/7/saved");
    const state = useOpportunityStore.getState();
    expect(state.opportunities.map((item) => item.saved)).toEqual([true, false]);
    expect(state.realEstateOpportunity?.saved).toBe(true);
    expect(state.savingIds).toEqual([]);
  });

  it("en treure crida DELETE i, si falla, no canvia l'estat i desa l'error", async () => {
    vi.mocked(fintechDel).mockRejectedValue(new ApiError("Opportunity could not be removed", 409, null));
    useOpportunityStore.setState({ opportunities: [{ id: 7, saved: true } as never] });

    expect(await useOpportunityStore.getState().toggleSaved(7, false)).toBe(false);

    expect(fintechDel).toHaveBeenCalledWith("/opportunities/7/saved");
    expect(useOpportunityStore.getState().opportunities[0].saved).toBe(true);
    expect(useOpportunityStore.getState().saveError).toEqual({ id: 7, message: SAVE_ERRORS.remove });
  });
});

describe("useOpportunityStore: publicar una novetat (US06.3)", () => {
  type Settle = { resolve: (value: unknown) => void; reject: (reason: unknown) => void };
  const draft = { title: "Avance de las obras", message: "Las obras de rehabilitación han comenzado." };
  const published = { id: 12, opportunity_id: 7, ...draft, published_at: "2026-12-07T18:42:10.123456Z" };
  const unprocessable = (...fields: string[]) =>
    new ApiError("HTTP Error 422", 422, {
      detail: fields.map((field) => ({ type: "string_too_short", loc: ["body", field], msg: "String should have at least 1 character" })),
    });

  it("envia el títol i el missatge a l'oportunitat i retorna la novetat publicada", async () => {
    post.mockResolvedValue(published);

    expect(await useOpportunityStore.getState().publishAnnouncement(7, draft)).toEqual(published);
    expect(post).toHaveBeenCalledWith("/opportunities/7/announcements", draft, { skipSessionRedirect: true });
    expect(useOpportunityStore.getState()).toMatchObject({ publishStatus: "success", publishDetails: "", publishFieldErrors: {} });
  });

  it("no torna a consultar «Mis oportunidades»: publicar no canvia l'oportunitat", async () => {
    post.mockResolvedValue(published);

    await useOpportunityStore.getState().publishAnnouncement(7, draft);

    expect(get).not.toHaveBeenCalled();
  });

  it("no envia una segona petició mentre la primera està en curs", async () => {
    let resolve!: (value: unknown) => void;
    post.mockReturnValue(new Promise((done) => { resolve = done; }));

    const first = useOpportunityStore.getState().publishAnnouncement(7, draft);
    expect(useOpportunityStore.getState().publishStatus).toBe("loading");
    expect(await useOpportunityStore.getState().publishAnnouncement(7, draft)).toBeNull();
    resolve(published);
    await first;

    expect(post).toHaveBeenCalledOnce();
  });

  it.each([
    ["title", { title: "Este campo es obligatorio." }],
    ["message", { message: "Este campo es obligatorio." }],
  ])("un 422 del camp %s es mostra sota el camp, sense missatge general", async (field, errors) => {
    post.mockRejectedValue(unprocessable(field));

    expect(await useOpportunityStore.getState().publishAnnouncement(7, draft)).toBeNull();
    expect(useOpportunityStore.getState()).toMatchObject({ publishStatus: "error", publishDetails: "", publishFieldErrors: errors });
  });

  it("un 422 amb els dos camps buits marca tots dos camps", async () => {
    post.mockRejectedValue(unprocessable("title", "message"));

    await useOpportunityStore.getState().publishAnnouncement(7, draft);

    expect(useOpportunityStore.getState().publishFieldErrors).toEqual({
      title: "Este campo es obligatorio.",
      message: "Este campo es obligatorio.",
    });
  });

  it.each([
    [new ApiError("Opportunity does not accept announcements", 409, null)],
    [new ApiError("Opportunity not found", 404, null)],
    [new ApiError("A promoting entity is required", 403, null)],
    [new ApiError("HTTP Error 422", 422, { detail: [] })],
    [new ApiError("Internal Server Error", 500, null)],
    [new TypeError("Failed to fetch")],
  ])("l'error %s mostra «No se ha podido publicar la novedad. Inténtalo de nuevo.»", async (error) => {
    post.mockRejectedValue(error);

    expect(await useOpportunityStore.getState().publishAnnouncement(7, draft)).toBeNull();
    expect(useOpportunityStore.getState()).toMatchObject({
      publishStatus: "error",
      publishDetails: "No se ha podido publicar la novedad. Inténtalo de nuevo.",
      publishFieldErrors: {},
    });
  });

  it("amb la sessió caducada (401) no mostra cap missatge i avisa SessionManager perquè porti al login", async () => {
    const expired = vi.fn();
    window.addEventListener(SESSION_EXPIRED, expired);
    post.mockRejectedValue(new ApiError("Invalid or missing session", 401, null));

    expect(await useOpportunityStore.getState().publishAnnouncement(7, draft)).toBeNull();
    window.removeEventListener(SESSION_EXPIRED, expired);

    expect(useOpportunityStore.getState()).toMatchObject({ publishStatus: "error", publishDetails: "" });
    expect(expired).toHaveBeenCalledOnce();
  });

  it.each([
    ["un èxit", (settle: Settle) => settle.resolve(published)],
    ["un 401", (settle: Settle) => settle.reject(new ApiError("Invalid or missing session", 401, null))],
    ["un error", (settle: Settle) => settle.reject(new ApiError("Internal Server Error", 500, null))],
  ])("%s d'una sessió anterior no expulsa la sessió nova ni toca el formulari", async (_case, finish) => {
    const expired = vi.fn();
    window.addEventListener(SESSION_EXPIRED, expired);
    let settle!: Settle;
    post.mockReturnValue(new Promise((resolve, reject) => { settle = { resolve, reject }; }));
    const pending = useOpportunityStore.getState().publishAnnouncement(7, draft);

    // Mentre la petició és en curs, la sessió es tanca i n'entra una altra.
    useAuthStore.getState().clearSession();
    useOpportunityStore.setState({ publishStatus: "idle" });
    finish(settle);

    expect(await pending).toBeNull();
    window.removeEventListener(SESSION_EXPIRED, expired);
    expect(expired).not.toHaveBeenCalled();
    expect(useOpportunityStore.getState()).toMatchObject({ publishStatus: "idle", publishDetails: "", publishFieldErrors: {} });
  });

  it.each([
    ["un èxit", (settle: Settle) => settle.resolve(published)],
    ["un error", (settle: Settle) => settle.reject(new ApiError("Internal Server Error", 500, null))],
  ])("%s que arriba després de tancar el formulari no toca la publicació nova", async (_case, finish) => {
    // Primera obertura: la petició queda en curs i el formulari es tanca (resetPublication).
    let first!: Settle;
    post.mockReturnValueOnce(new Promise((resolve, reject) => { first = { resolve, reject }; }));
    const stale = useOpportunityStore.getState().publishAnnouncement(7, draft);
    useOpportunityStore.getState().resetPublication();

    // Segona obertura: una altra petició, també en curs.
    let second!: Settle;
    post.mockReturnValueOnce(new Promise((resolve, reject) => { second = { resolve, reject }; }));
    const current = useOpportunityStore.getState().publishAnnouncement(7, draft);
    expect(post).toHaveBeenCalledTimes(2);

    finish(first);
    expect(await stale).toBeNull();
    // La segona continua en curs: el botó no es reactiva ni apareix cap error aliè.
    expect(useOpportunityStore.getState()).toMatchObject({ publishStatus: "loading", publishDetails: "", publishFieldErrors: {} });

    second.resolve(published);
    expect(await current).toEqual(published);
    expect(useOpportunityStore.getState().publishStatus).toBe("success");
  });

  it("una resposta que arriba després de tancar el formulari el deixa en repòs", async () => {
    let settle!: Settle;
    post.mockReturnValue(new Promise((resolve, reject) => { settle = { resolve, reject }; }));
    const stale = useOpportunityStore.getState().publishAnnouncement(7, draft);
    useOpportunityStore.getState().resetPublication();

    settle.reject(new ApiError("HTTP Error 422", 422, { detail: [{ loc: ["body", "title"] }] }));

    expect(await stale).toBeNull();
    expect(useOpportunityStore.getState()).toMatchObject({ publishStatus: "idle", publishDetails: "", publishFieldErrors: {} });
  });

  it("resetPublication deixa la publicació com al principi", async () => {
    post.mockRejectedValue(unprocessable("title"));
    await useOpportunityStore.getState().publishAnnouncement(7, draft);

    useOpportunityStore.getState().resetPublication();

    expect(useOpportunityStore.getState()).toMatchObject({ publishStatus: "idle", publishDetails: "", publishFieldErrors: {} });
  });
});

describe("useOpportunityStore: descartar «Mis oportunidades» (US05.2)", () => {
  const mine = {
    summary: { committed_cents: 0, published_count: 0, in_funding_count: 0, pending_review_count: 0 },
    opportunities: [],
  };
  const entities = [{ user_id: 2, legal_name: "Promociones Ejemplo SL" }];
  const empty = { myOpportunitiesStatus: "idle", myOpportunitiesError: "", myOpportunities: null, promoterName: null };
  const respondMine = (response: () => Promise<unknown>) =>
    get.mockImplementation((path) => path === "/promotingentity" ? Promise.resolve(entities) : response());

  it("resetMyOpportunities esborra la llista, el resum i el nom de l'entitat", async () => {
    respondMine(() => Promise.resolve(mine));
    await useOpportunityStore.getState().fetchMyOpportunities(2);
    expect(useOpportunityStore.getState()).toMatchObject({ myOpportunities: mine, promoterName: "Promociones Ejemplo SL" });

    useOpportunityStore.getState().resetMyOpportunities();

    expect(useOpportunityStore.getState()).toMatchObject(empty);
  });

  it.each([
    ["correcta", (settle: { resolve: (value: unknown) => void }) => settle.resolve(mine)],
    ["d'error", (settle: { reject: (error: unknown) => void }) => settle.reject(new ApiError("HTTP Error 500", 500, null))],
  ])("una resposta %s que arriba després de resetMyOpportunities es descarta", async (_, finish) => {
    let settle!: { resolve: (value: unknown) => void; reject: (error: unknown) => void };
    respondMine(() => new Promise((resolve, reject) => { settle = { resolve, reject }; }));
    const stale = useOpportunityStore.getState().fetchMyOpportunities(2);
    useOpportunityStore.getState().resetMyOpportunities();

    finish(settle);
    await stale;

    expect(useOpportunityStore.getState()).toMatchObject(empty);
  });
});
