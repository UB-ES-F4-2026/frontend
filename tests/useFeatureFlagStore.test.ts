import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechGet } from "../src/service/api";
import { useFeatureFlagStore } from "../src/store/useFeatureFlagStore";

vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const get = vi.mocked(fintechGet);

beforeEach(() => {
  vi.resetAllMocks();
  useFeatureFlagStore.setState(useFeatureFlagStore.getInitialState(), true);
});

describe("useFeatureFlagStore aïllat de l'API", () => {
  it("comença sense cap flag actiu", () => {
    expect(useFeatureFlagStore.getState()).toMatchObject({ status: "idle", flags: {} });
  });

  it("desa els flags avaluats pel backend sense redirigir els visitants", async () => {
    const controller = new AbortController();
    get.mockResolvedValue({ demo_banner: true, other: false });

    await useFeatureFlagStore.getState().load(controller.signal);

    expect(get).toHaveBeenCalledWith("/feature-flags", { signal: controller.signal, skipSessionRedirect: true });
    expect(useFeatureFlagStore.getState()).toMatchObject({
      status: "success",
      flags: { demo_banner: true, other: false },
    });
  });

  it.each([
    [{ demo_banner: "true", other: 1, ok: true }, { ok: true }],
    [["demo_banner"], {}],
    [null, {}],
  ])("descarta els valors que no són booleans (%j)", async (body, flags) => {
    get.mockResolvedValue(body);

    await useFeatureFlagStore.getState().load();

    expect(useFeatureFlagStore.getState().flags).toEqual(flags);
  });

  it.each([
    new ApiError("Unavailable", 503, null),
    new TypeError("Failed to fetch"),
  ])("si la petició falla apaga tots els flags (%s)", async (error) => {
    useFeatureFlagStore.setState({ status: "success", flags: { demo_banner: true } });
    get.mockRejectedValue(error);

    await useFeatureFlagStore.getState().load();

    expect(useFeatureFlagStore.getState()).toMatchObject({ status: "error", flags: {} });
  });

  it("ignora la resposta d'una petició avortada", async () => {
    const controller = new AbortController();
    useFeatureFlagStore.setState({ status: "success", flags: { demo_banner: false } });
    get.mockImplementation(async () => {
      controller.abort();
      return { demo_banner: true };
    });

    await useFeatureFlagStore.getState().load(controller.signal);

    expect(useFeatureFlagStore.getState().flags).toEqual({ demo_banner: false });
  });
});
