import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fintechGet } from "../src/service/api";
import {
  NOTIFICATION_ERROR,
  NOTIFICATION_NOT_FOUND,
  NOTIFICATIONS_ERROR,
  useNotificationStore,
} from "../src/store/useNotificationStore";

// Conservem ApiError real, però cap test arriba a la xarxa.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const get = vi.mocked(fintechGet);

// Cos de NotificationRead (backend: app/schemas/notification.py), com al seed dels E2E. Tots els
// elements porten els camps dels dos tipus, amb null els que no són del seu.
const item = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 31, type: "announcement", opportunity_id: 7, opportunity_title: "Piso en Girona", title: "Avance de las obras",
  preview: "Las obras de rehabilitación han comenzado. Os informaremos de los próximos avances.", amount_cents: null,
  published_at: "2026-12-07T18:42:10.123456Z", is_read: false, ...overrides,
});
// Un repartiment rebut (US08.1): sense títol ni text, amb la part que ha rebut l'usuari.
const distribution = (overrides: Record<string, unknown> = {}) => item({
  id: 41, type: "distribution", opportunity_id: 34, opportunity_title: "Residencial Poblenou – 8 viviendas",
  title: null, preview: null, amount_cents: 1550, published_at: "2026-12-08T16:00:00Z", ...overrides,
});
// El store només desa els camps del tipus de cada notificació: els que arriben nuls no hi són.
const stored = (body: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== null));
const ITEMS = [
  item(),
  item({ id: 30, title: "Licencia de obras concedida", preview: "El Ayuntamiento ha concedido la licencia…", published_at: "2026-12-06T18:00:00Z" }),
  item({
    id: 29, opportunity_id: 9, opportunity_title: "Cervecera artesana en Girona", title: "Novedades del proyecto",
    preview: "Hemos completado la primera fase.", published_at: "2026-12-05T18:00:00Z", is_read: true,
  }),
];
// Cos de NotificationsRead: un objecte amb el comptador i la llista, no una llista plana.
const list = (notifications = ITEMS) => ({
  unread_count: notifications.filter((notification) => !notification.is_read).length,
  notifications,
});
// Cos de NotificationDetailRead: el missatge sencer, que pot tenir salts de línia.
const detail = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 31, type: "announcement", opportunity_id: 7, opportunity_title: "Piso en Girona", title: "Avance de las obras",
  message: "Las obras de rehabilitación han comenzado.\n\nOs informaremos de los próximos avances.", amount_cents: null,
  published_at: "2026-12-07T18:42:10.123456Z", is_read: true, ...overrides,
});
const distributionDetail = (overrides: Record<string, unknown> = {}) => detail({
  id: 41, type: "distribution", opportunity_id: 34, opportunity_title: "Residencial Poblenou – 8 viviendas",
  title: null, message: null, amount_cents: 1550, published_at: "2026-12-08T16:00:00Z", ...overrides,
});

// Resposta que el test allibera quan vol.
const pending = () => {
  let resolve!: (value: unknown) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
};
const lastSignal = () => (get.mock.lastCall?.[1] as { signal: AbortSignal }).signal;

beforeEach(() => {
  vi.resetAllMocks();
  useNotificationStore.getState().reset();
  useNotificationStore.setState(useNotificationStore.getInitialState(), true);
});

describe("useNotificationStore: llista de GET /me/notifications", () => {
  it("consulta /me/notifications i desa la llista en l'ordre en què l'envia el backend", async () => {
    get.mockResolvedValue(list());

    const result = await useNotificationStore.getState().fetchNotifications();

    expect(get).toHaveBeenCalledExactlyOnceWith("/me/notifications", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(result).toEqual(ITEMS.map(stored));
    expect(result?.map((notification) => notification.id)).toEqual([31, 30, 29]);
    expect(useNotificationStore.getState()).toMatchObject({ status: "success", details: "", notifications: ITEMS.map(stored) });
  });

  it("barreja els repartiments amb les novetats en l'ordre del backend i en desa l'oportunitat i l'import (US08.1)", async () => {
    get.mockResolvedValue(list([distribution(), ...ITEMS.slice(0, 2), distribution({ id: 40, amount_cents: 123456, is_read: true })]));

    const result = await useNotificationStore.getState().fetchNotifications();

    expect(result?.map(({ id, type }) => [id, type])).toEqual([
      [41, "distribution"], [31, "announcement"], [30, "announcement"], [40, "distribution"],
    ]);
    expect(result?.[0]).toEqual({
      id: 41, type: "distribution", opportunity_id: 34, opportunity_title: "Residencial Poblenou – 8 viviendas",
      amount_cents: 1550, published_at: "2026-12-08T16:00:00Z", is_read: false,
    });
    expect(result?.[1]).toEqual(stored(ITEMS[0]));
    expect(result?.[3]).toMatchObject({ amount_cents: 123456, is_read: true });
  });

  it("una notificació d'un tipus que encara no coneix no es mostra, però la resta sí", async () => {
    get.mockResolvedValue(list([item({ id: 50, type: "refund", title: null, preview: null }), distribution(), ...ITEMS]));

    const result = await useNotificationStore.getState().fetchNotifications();

    expect(result?.map(({ id }) => id)).toEqual([41, 31, 30, 29]);
    expect(useNotificationStore.getState()).toMatchObject({ status: "success", details: "" });
  });

  it("sense notificacions, la llista buida és un èxit", async () => {
    get.mockResolvedValue({ unread_count: 0, notifications: [] });

    expect(await useNotificationStore.getState().fetchNotifications()).toEqual([]);
    expect(useNotificationStore.getState()).toMatchObject({ status: "success", notifications: [] });
  });

  it.each([
    ["una llista plana", ITEMS],
    ["un cos buit", null],
    ["notifications que no és una llista", { unread_count: 0, notifications: null }],
    ["un id que no és numèric", list([item({ id: "31" })])],
    ["is_read que no és booleà", list([item({ is_read: "false" })])],
    ["una notificació sense vista prèvia", list([item({ preview: undefined })])],
    ["una novetat sense títol", list([item({ title: null })])],
    ["una notificació sense oportunitat", list([item({ opportunity_title: null })])],
    ["una notificació sense tipus", list([item({ type: undefined })])],
    ["un tipus que no és text", list([item({ type: 1 })])],
    ["un repartiment sense import", list([distribution({ amount_cents: null })])],
    ["un repartiment de 0 cèntims", list([distribution({ amount_cents: 0 })])],
    ["un import negatiu", list([distribution({ amount_cents: -1550 })])],
    ["un import amb fracció de cèntim", list([distribution({ amount_cents: 15.5 })])],
    ["un import en text", list([distribution({ amount_cents: "1550" })])],
  ])("una resposta amb %s és un error genèric", async (_case, body) => {
    get.mockResolvedValue(body);

    expect(await useNotificationStore.getState().fetchNotifications()).toBeNull();
    expect(useNotificationStore.getState()).toMatchObject({ status: "error", details: NOTIFICATIONS_ERROR, notifications: null });
  });

  it.each([
    ["un error del servidor", new ApiError("Service unavailable", 503, null)],
    ["un error de xarxa", new TypeError("Failed to fetch")],
  ])("%s mostra el missatge genèric", async (_case, error) => {
    get.mockRejectedValue(error);

    await useNotificationStore.getState().fetchNotifications();

    expect(useNotificationStore.getState()).toMatchObject({ status: "error", details: NOTIFICATIONS_ERROR, notifications: null });
  });

  it("amb la sessió caducada no deixa cap missatge: SessionManager porta al login", async () => {
    get.mockRejectedValue(new ApiError("Invalid or missing session", 401, null));

    await useNotificationStore.getState().fetchNotifications();

    expect(useNotificationStore.getState()).toMatchObject({ status: "error", details: "", notifications: null });
  });

  it("no repeteix la consulta mentre encara carrega", async () => {
    const response = pending();
    get.mockReturnValue(response.promise as Promise<never>);

    const first = useNotificationStore.getState().fetchNotifications();
    expect(await useNotificationStore.getState().fetchNotifications()).toBeNull();
    response.resolve(list());

    expect(await first).toEqual(ITEMS.map(stored));
    expect(get).toHaveBeenCalledOnce();
  });

  it("en tornar-la a demanar, conserva la llista anterior mentre carrega i després la substitueix", async () => {
    get.mockResolvedValueOnce(list());
    await useNotificationStore.getState().fetchNotifications();
    const response = pending();
    get.mockReturnValueOnce(response.promise as Promise<never>);

    const refresh = useNotificationStore.getState().fetchNotifications();
    expect(useNotificationStore.getState()).toMatchObject({ status: "loading", notifications: ITEMS.map(stored) });
    const updated = [item({ is_read: true }), ...ITEMS.slice(1)];
    response.resolve(list(updated));

    expect(await refresh).toEqual(updated.map(stored));
    expect(useNotificationStore.getState().notifications).toEqual(updated.map(stored));
  });

  it("reset() avorta la consulta pendent i descarta la resposta tardana", async () => {
    const response = pending();
    get.mockReturnValue(response.promise as Promise<never>);

    const request = useNotificationStore.getState().fetchNotifications();
    const signal = lastSignal();
    useNotificationStore.getState().reset();
    response.resolve(list());

    expect(await request).toBeNull();
    expect(signal.aborted).toBe(true);
    expect(useNotificationStore.getState()).toMatchObject({ status: "idle", details: "", notifications: null });
  });
});

describe("useNotificationStore: detall de GET /me/notifications/{id}", () => {
  it("consulta la notificació i desa la novetat completa", async () => {
    get.mockResolvedValue(detail());

    const result = await useNotificationStore.getState().fetchNotification(31);

    expect(get).toHaveBeenCalledExactlyOnceWith("/me/notifications/31", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(result).toEqual(stored(detail()));
    expect(useNotificationStore.getState()).toMatchObject({ detailStatus: "success", detailDetails: "", notification: stored(detail()) });
  });

  it("d'un repartiment desa l'oportunitat i l'import rebut (US08.1)", async () => {
    get.mockResolvedValue(distributionDetail());

    const result = await useNotificationStore.getState().fetchNotification(41);

    expect(get).toHaveBeenCalledExactlyOnceWith("/me/notifications/41", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    const expected = {
      id: 41, type: "distribution", opportunity_id: 34, opportunity_title: "Residencial Poblenou – 8 viviendas",
      amount_cents: 1550, published_at: "2026-12-08T16:00:00Z", is_read: true,
    };
    expect(result).toEqual(expected);
    expect(useNotificationStore.getState()).toMatchObject({ detailStatus: "success", detailDetails: "", notification: expected });
  });

  it("la marca com a llegida a la llista ja carregada, sense moure-la ni tocar les altres", async () => {
    get.mockResolvedValueOnce(list());
    await useNotificationStore.getState().fetchNotifications();
    get.mockResolvedValueOnce(detail({ id: 30, title: "Licencia de obras concedida" }));

    await useNotificationStore.getState().fetchNotification(30);

    const notifications = useNotificationStore.getState().notifications;
    expect(notifications?.map(({ id, is_read }) => [id, is_read])).toEqual([[31, false], [30, true], [29, true]]);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("llegir un repartiment el marca llegit a la llista igual que una novetat, i conserva l'import", async () => {
    get.mockResolvedValueOnce(list([distribution(), ...ITEMS]));
    await useNotificationStore.getState().fetchNotifications();
    get.mockResolvedValueOnce(distributionDetail());

    await useNotificationStore.getState().fetchNotification(41);

    const notifications = useNotificationStore.getState().notifications;
    expect(notifications?.map(({ id, is_read }) => [id, is_read])).toEqual([[41, true], [31, false], [30, false], [29, true]]);
    expect(notifications?.[0]).toMatchObject({ type: "distribution", amount_cents: 1550 });
  });

  it("sense la llista carregada (enllaç directe) només desa el detall", async () => {
    get.mockResolvedValue(detail());

    await useNotificationStore.getState().fetchNotification(31);

    expect(useNotificationStore.getState().notifications).toBeNull();
  });

  it("una notificació llegida es pot tornar a obrir", async () => {
    get.mockResolvedValue(detail());

    await useNotificationStore.getState().fetchNotification(31);
    useNotificationStore.getState().resetDetail();
    const reopened = await useNotificationStore.getState().fetchNotification(31);

    expect(reopened).toEqual(stored(detail()));
    expect(get).toHaveBeenCalledTimes(2);
    expect(useNotificationStore.getState().detailStatus).toBe("success");
  });

  it("un 404 (no existeix o és d'un altre usuari) es mostra com a no disponible", async () => {
    get.mockRejectedValue(new ApiError("Notification not found", 404, { detail: "Notification not found" }));

    expect(await useNotificationStore.getState().fetchNotification(99)).toBeNull();
    expect(useNotificationStore.getState()).toMatchObject({
      detailStatus: "not_found", detailDetails: NOTIFICATION_NOT_FOUND, notification: null,
    });
  });

  it.each([
    ["un error del servidor", new ApiError("Service unavailable", 503, null)],
    ["un error de xarxa", new TypeError("Failed to fetch")],
  ])("%s mostra el missatge genèric", async (_case, error) => {
    get.mockRejectedValue(error);

    await useNotificationStore.getState().fetchNotification(31);

    expect(useNotificationStore.getState()).toMatchObject({ detailStatus: "error", detailDetails: NOTIFICATION_ERROR, notification: null });
  });

  it("amb la sessió caducada no deixa cap missatge", async () => {
    get.mockRejectedValue(new ApiError("Invalid or missing session", 401, null));

    await useNotificationStore.getState().fetchNotification(31);

    expect(useNotificationStore.getState()).toMatchObject({ detailStatus: "error", detailDetails: "" });
  });

  it.each([
    ["una novetat sense missatge", detail({ message: undefined })],
    ["una novetat sense títol", detail({ title: null })],
    ["un repartiment sense import", distributionDetail({ amount_cents: null })],
    ["un repartiment de 0 cèntims", distributionDetail({ amount_cents: 0 })],
    ["un tipus que no coneix", detail({ type: "refund" })],
    ["una notificació sense tipus", detail({ type: undefined })],
  ])("una resposta amb %s és un error genèric", async (_case, body) => {
    get.mockResolvedValue(body);

    expect(await useNotificationStore.getState().fetchNotification(31)).toBeNull();
    expect(useNotificationStore.getState()).toMatchObject({ detailStatus: "error", detailDetails: NOTIFICATION_ERROR });
  });

  it("no repeteix la consulta de la mateixa notificació mentre carrega", async () => {
    const response = pending();
    get.mockReturnValue(response.promise as Promise<never>);

    const first = useNotificationStore.getState().fetchNotification(31);
    expect(await useNotificationStore.getState().fetchNotification(31)).toBeNull();
    response.resolve(detail());

    expect(await first).toEqual(stored(detail()));
    expect(get).toHaveBeenCalledOnce();
  });

  it("si s'obre una altra notificació abans que respongui la primera, només compta l'última", async () => {
    const first = pending();
    get.mockReturnValueOnce(first.promise as Promise<never>);
    get.mockResolvedValueOnce(detail({ id: 30, title: "Licencia de obras concedida" }));

    const late = useNotificationStore.getState().fetchNotification(31);
    const firstSignal = lastSignal();
    await useNotificationStore.getState().fetchNotification(30);
    first.resolve(detail());

    expect(await late).toBeNull();
    expect(firstSignal.aborted).toBe(true);
    expect(useNotificationStore.getState().notification).toMatchObject({ id: 30, title: "Licencia de obras concedida" });
  });

  it("resetDetail() descarta una resposta o un error tardans", async () => {
    const success = pending();
    get.mockReturnValueOnce(success.promise as Promise<never>);
    const request = useNotificationStore.getState().fetchNotification(31);
    useNotificationStore.getState().resetDetail();
    success.resolve(detail());
    expect(await request).toBeNull();

    const failure = pending();
    get.mockReturnValueOnce(failure.promise as Promise<never>);
    const failed = useNotificationStore.getState().fetchNotification(31);
    useNotificationStore.getState().resetDetail();
    failure.reject(new ApiError("Service unavailable", 503, null));
    expect(await failed).toBeNull();

    expect(useNotificationStore.getState()).toMatchObject({ detailStatus: "idle", detailDetails: "", notification: null });
  });

  it("reset() descarta també el detall i la llista", async () => {
    get.mockResolvedValueOnce(list());
    await useNotificationStore.getState().fetchNotifications();
    get.mockResolvedValueOnce(detail());
    await useNotificationStore.getState().fetchNotification(31);

    useNotificationStore.getState().reset();

    expect(useNotificationStore.getState()).toMatchObject({
      status: "idle", notifications: null, detailStatus: "idle", notification: null,
    });
  });
});
