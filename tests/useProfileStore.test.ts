import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechGet } from "../src/service/api";
import { PROFILE_ERROR, useProfileStore } from "../src/store/useProfileStore";

// Conservem ApiError real, però cap test arriba a la xarxa.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const get = vi.mocked(fintechGet);

// Cos de UserMeRead (backend: app/schemas/auth.py) d'un compte sense entitat promotora.
const me = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 1, email: "laura@example.com", first_name: "Laura", last_name: "García López", phone: "+34612345678",
  created_at: "2026-11-09T12:00:00Z", is_promoter: false, is_moderator: false, entity: null,
  has_pending_moderation: false, ...overrides,
});
const ENTITY = { legal_name: "Empresa Ejemplo SL", founding_year: 2018, location: "Barcelona, España" };

beforeEach(() => {
  vi.resetAllMocks();
  useProfileStore.getState().reset();
  useProfileStore.setState(useProfileStore.getInitialState(), true);
});

describe("useProfileStore: dades del compte de GET /auth/me", () => {
  it("consulta /auth/me i desa les dades personals d'un compte sense entitat", async () => {
    get.mockResolvedValue(me());

    const result = await useProfileStore.getState().fetchProfile();

    expect(get).toHaveBeenCalledExactlyOnceWith("/auth/me", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(result).toEqual({
      email: "laura@example.com", first_name: "Laura", last_name: "García López", phone: "+34612345678", entity: null,
    });
    expect(useProfileStore.getState()).toMatchObject({ status: "success", details: "", profile: result });
  });

  it("desa l'entitat promotora d'un compte que en té", async () => {
    get.mockResolvedValue(me({ is_promoter: true, entity: ENTITY }));

    expect((await useProfileStore.getState().fetchProfile())?.entity).toEqual(ENTITY);
  });

  it("conserva l'entitat quan l'any de fundació i la ubicació no estan informats", async () => {
    get.mockResolvedValue(me({ entity: { legal_name: "Promocions SL", founding_year: null, location: null } }));

    expect((await useProfileStore.getState().fetchProfile())?.entity).toEqual({
      legal_name: "Promocions SL", founding_year: null, location: null,
    });
  });

  it("tracta com a no informats els textos buits i retalla els espais", async () => {
    get.mockResolvedValue(me({
      first_name: "  Laura ", last_name: "   ", phone: "",
      entity: { legal_name: " Promocions SL ", founding_year: 2018, location: "  " },
    }));

    expect(await useProfileStore.getState().fetchProfile()).toEqual({
      email: "laura@example.com", first_name: "Laura", last_name: null, phone: null,
      entity: { legal_name: "Promocions SL", founding_year: 2018, location: null },
    });
  });

  it.each([
    ["sense nom, cognoms ni telèfon (compte antic)", { first_name: null, last_name: null, phone: null }],
    ["sense els camps opcionals", { first_name: undefined, last_name: undefined, phone: undefined }],
    ["amb valors que no són text", { first_name: 7, last_name: {}, phone: ["+34"] }],
  ])("accepta un compte %s i els deixa com a no informats", async (_label, fields) => {
    get.mockResolvedValue(me(fields));

    expect(await useProfileStore.getState().fetchProfile()).toMatchObject({ first_name: null, last_name: null, phone: null });
    expect(useProfileStore.getState().status).toBe("success");
  });

  it.each([
    ["sense camp entity (resposta de UserRead)", undefined],
    ["sense raó social", { founding_year: 2018, location: "Barcelona" }],
    ["amb raó social buida", { legal_name: "  ", founding_year: null, location: null }],
    ["que no és un objecte", "Empresa Ejemplo SL"],
  ])("no mostra cap entitat amb una entitat %s", async (_label, entity) => {
    get.mockResolvedValue(me({ entity }));

    expect((await useProfileStore.getState().fetchProfile())?.entity).toBeNull();
  });

  it.each([
    ["amb decimals", 2018.5],
    ["com a text", "2018"],
  ])("no mostra un any de fundació %s", async (_label, founding_year) => {
    get.mockResolvedValue(me({ entity: { ...ENTITY, founding_year } }));

    expect((await useProfileStore.getState().fetchProfile())?.entity?.founding_year).toBeNull();
  });

  it.each([
    ["sense correu", me({ email: undefined })],
    ["amb correu buit", me({ email: " " })],
    ["que no és un objecte", "OK"],
    ["buida", undefined],
  ])("tracta una resposta %s com a error", async (_label, body) => {
    get.mockResolvedValue(body);

    expect(await useProfileStore.getState().fetchProfile()).toBeNull();
    expect(useProfileStore.getState()).toMatchObject({ status: "error", details: PROFILE_ERROR, profile: null });
  });

  it.each([
    ["404", new ApiError("Not found", 404, null)],
    ["500", new ApiError("Server error", 500, null)],
    ["xarxa", new TypeError("Failed to fetch")],
  ])("mostra un error genèric sense detalls interns davant un error %s", async (_label, error) => {
    get.mockRejectedValue(error);

    expect(await useProfileStore.getState().fetchProfile()).toBeNull();
    expect(useProfileStore.getState()).toMatchObject({ status: "error", details: PROFILE_ERROR, profile: null });
  });

  it("amb la sessió caducada (401) no mostra cap missatge: SessionManager porta al login", async () => {
    get.mockRejectedValue(new ApiError("Invalid or missing session", 401, null));

    expect(await useProfileStore.getState().fetchProfile()).toBeNull();
    expect(useProfileStore.getState()).toMatchObject({ status: "error", details: "", profile: null });
  });

  it("no mostra les dades anteriors mentre torna a consultar i evita peticions duplicades", async () => {
    get.mockResolvedValueOnce(me());
    await useProfileStore.getState().fetchProfile();
    let resolve!: (value: unknown) => void;
    get.mockReturnValueOnce(new Promise((done) => { resolve = done; }));

    const pending = useProfileStore.getState().fetchProfile();
    expect(useProfileStore.getState()).toMatchObject({ status: "loading", profile: null });
    expect(await useProfileStore.getState().fetchProfile()).toBeNull();
    expect(get).toHaveBeenCalledTimes(2);

    resolve(me({ first_name: "Ada" }));
    await pending;
    expect(useProfileStore.getState().profile?.first_name).toBe("Ada");
  });

  it("descarta una resposta pendent després de reset (sortir o canviar de compte)", async () => {
    let resolve!: (value: unknown) => void;
    get.mockReturnValue(new Promise((done) => { resolve = done; }));
    const pending = useProfileStore.getState().fetchProfile();
    const signal = get.mock.calls[0][1]?.signal;

    useProfileStore.getState().reset();
    expect(signal?.aborted).toBe(true);
    resolve(me({ entity: ENTITY }));

    expect(await pending).toBeNull();
    expect(useProfileStore.getState()).toMatchObject({ status: "idle", details: "", profile: null });
  });

  it("descarta l'error d'una consulta anterior que acaba després de reset", async () => {
    let reject!: (error: unknown) => void;
    get.mockReturnValue(new Promise((_, fail) => { reject = fail; }));
    const pending = useProfileStore.getState().fetchProfile();

    useProfileStore.getState().reset();
    reject(new DOMException("The operation was aborted.", "AbortError"));

    expect(await pending).toBeNull();
    expect(useProfileStore.getState()).toMatchObject({ status: "idle", details: "" });
  });
});
