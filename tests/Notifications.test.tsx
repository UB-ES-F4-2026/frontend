import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NotificationDetail from "../src/pages/notifications/NotificationDetail";
import NotificationList from "../src/pages/notifications/NotificationList";
import NotificationsPage from "../src/pages/notifications/NotificationsPage";
import { ApiError, fintechGet } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import { useNotificationStore } from "../src/store/useNotificationStore";

// Pàgines i store reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const get = vi.mocked(fintechGet);

const investor = { id: 1, email: "inversora@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: false };
const other = { ...investor, id: 2, email: "otra@example.com" };

// Les tres notificacions del seed dels E2E: dues sense llegir i una de llegida, de la més recent a
// la més antiga (backend: NotificationRead).
const item = (overrides: Record<string, unknown> = {}) => ({
  id: 31, type: "announcement", opportunity_id: 7, opportunity_title: "Piso en Girona", title: "Avance de las obras",
  preview: "Las obras de rehabilitación han comenzado. Os informaremos de los próximos avances.", amount_cents: null,
  published_at: "2026-12-07T18:42:10.123456Z", is_read: false, ...overrides,
});
// Un repartiment rebut (US08.1): el backend només envia l'oportunitat i la part de l'usuari.
const distribution = (overrides: Record<string, unknown> = {}) => item({
  id: 41, type: "distribution", opportunity_id: 34, opportunity_title: "Residencial Poblenou – 8 viviendas",
  title: null, preview: null, amount_cents: 1550, published_at: "2026-12-08T16:00:00Z", ...overrides,
});
const ITEMS = [
  item(),
  item({
    id: 30, title: "Licencia de obras concedida", published_at: "2026-12-06T18:00:00Z",
    preview: "El Ayuntamiento ha concedido la licencia de obras mayores para la rehabilitación…",
  }),
  item({
    id: 29, opportunity_id: 9, opportunity_title: "Cervecera artesana en Girona", title: "Novedades del proyecto",
    preview: "Hemos completado la primera fase del proyecto.", published_at: "2026-12-05T23:30:00Z", is_read: true,
  }),
];
const list = (notifications = ITEMS) => ({
  unread_count: notifications.filter((notification) => !notification.is_read).length,
  notifications,
});
const DETAIL = {
  id: 31, type: "announcement", opportunity_id: 7, opportunity_title: "Piso en Girona", title: "Avance de las obras",
  message: "Las obras de rehabilitación han comenzado. Os informaremos de los próximos avances.\n\nEsta semana se ha montado el andamio.",
  amount_cents: null, published_at: "2026-12-07T18:42:10.123456Z", is_read: true,
};
const DISTRIBUTION_DETAIL = {
  id: 41, type: "distribution", opportunity_id: 34, opportunity_title: "Residencial Poblenou – 8 viviendas",
  title: null, message: null, amount_cents: 1550, published_at: "2026-12-08T16:00:00Z", is_read: true,
};
const RECEIVED = "Has recibido 15,50 €. El importe ya forma parte de tu saldo disponible.";

// Respostes de cada ruta en ordre: un Error es llança, una promesa es queda pendent.
let responses: Record<string, unknown[]>;
const respond = (url: string, ...values: unknown[]) => { responses[url] = values; };
// Resposta que el test allibera quan vol, per observar l'estat de càrrega.
const deferred = () => {
  let finish!: (value: unknown) => void;
  const promise = new Promise((resolve) => { finish = resolve; });
  return { promise, resolve: (value: unknown) => act(async () => { finish(value); }) };
};
const requested = () => get.mock.calls.map(([url]) => url);

// Sense rol: un <output> seria un altre role="status" i es confondria amb la càrrega.
function CurrentPath() {
  return <p aria-label="Ruta actual">{useLocation().pathname}</p>;
}

const renderNotifications = (path = "/notifications") => {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/notifications" element={<NotificationsPage />}>
          <Route index element={<NotificationList />} />
          <Route path=":id" element={<NotificationDetail />} />
        </Route>
        <Route path="/my-data" element={<h2>Sección simulada: datos</h2>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );
  return { ...view, user: userEvent.setup() };
};

const notificationList = () => screen.findByRole("list", { name: "Notificaciones" });
const rows = (listElement: HTMLElement) => within(listElement).getAllByRole("link");
const row = (title: string) => screen.getByRole("link", { name: new RegExp(title) });

beforeEach(() => {
  vi.resetAllMocks();
  useNotificationStore.getState().reset();
  useNotificationStore.setState(useNotificationStore.getInitialState(), true);
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useAuthStore.setState({ active_account: investor, sessionChecked: true });
  responses = { "/me/notifications": [list()], "/me/notifications/31": [DETAIL] };
  get.mockImplementation(async (url: string) => {
    const queue = responses[url];
    if (!queue?.length) throw new Error(`Petició inesperada: ${url}`);
    const value = queue.length > 1 ? queue.shift() : queue[0];
    if (value instanceof Error) throw value;
    return value;
  });
});

describe("Notificaciones: pantalla (US05.3 c2)", () => {
  it("mostra el títol i el subtítol a la llista i al detall", async () => {
    const { unmount } = renderNotifications();
    expect(screen.getByRole("heading", { level: 1, name: "Notificaciones" })).toBeInTheDocument();
    expect(screen.getByText("Consulta las novedades de las oportunidades en las que has invertido.")).toBeInTheDocument();
    await notificationList();
    unmount();

    renderNotifications("/notifications/31");
    expect(screen.getByRole("heading", { level: 1, name: "Notificaciones" })).toBeInTheDocument();
    expect(screen.getByText("Consulta las novedades de las oportunidades en las que has invertido.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 2, name: "Avance de las obras" })).toBeInTheDocument();
  });
});

describe("Notificaciones: llista (US05.3 c3 i c4)", () => {
  it("mostra cada novetat amb l'oportunitat, el títol, la data de publicació i la vista prèvia", async () => {
    renderNotifications();
    const first = rows(await notificationList())[0];

    expect(first).toHaveAttribute("href", "/notifications/31");
    expect(within(first).getByText("Piso en Girona")).toBeInTheDocument();
    expect(within(first).getByText("Avance de las obras")).toBeInTheDocument();
    expect(within(first).getByText("Las obras de rehabilitación han comenzado. Os informaremos de los próximos avances.")).toBeInTheDocument();
    const date = within(first).getByText("7 dic 2026");
    expect(date.tagName).toBe("TIME");
    expect(date).toHaveAttribute("datetime", "2026-12-07T18:42:10.123456Z");
    expect(requested()).toEqual(["/me/notifications"]);
  });

  it("les mostra totes en una sola llista, de la més recent a la més antiga, cadascuna amb la seva oportunitat", async () => {
    renderNotifications();
    const links = rows(await notificationList());

    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/notifications/31", "/notifications/30", "/notifications/29"]);
    expect(links[1]).toHaveTextContent("Piso en Girona");
    expect(links[1]).toHaveTextContent("Licencia de obras concedida");
    expect(links[2]).toHaveTextContent("Cervecera artesana en Girona");
    expect(links[2]).toHaveTextContent("Novedades del proyecto");
    // La data es mostra en l'hora de la plataforma: les 23:30 UTC del 5 ja són dia 6 a Madrid.
    expect(within(links[2]).getByText("6 dic 2026")).toBeInTheDocument();
  });

  it("no demana el detall en passar per sobre d'una notificació: obrir-la la marcaria com a llegida", async () => {
    const { user } = renderNotifications();
    await notificationList();

    await user.hover(row("Avance de las obras"));

    expect(requested()).toEqual(["/me/notifications"]);
  });
});

describe("Notificaciones: estat de lectura (US05.3 c8)", () => {
  it("les no llegides surten en negreta i ho diuen als lectors de pantalla; les llegides, no", async () => {
    renderNotifications();
    await notificationList();

    for (const title of ["Avance de las obras", "Licencia de obras concedida"]) {
      expect(screen.getByText(title)).toHaveClass("font-bold");
      expect(within(row(title)).getByText("Sin leer.")).toHaveClass("sr-only");
    }
    expect(screen.getByText("Novedades del proyecto")).not.toHaveClass("font-bold");
    expect(within(row("Novedades del proyecto")).queryByText("Sin leer.")).not.toBeInTheDocument();
  });
});

describe("Notificaciones: llegir una notificació (US05.3 c9 i c10)", () => {
  it("en prémer-la mostra la novetat completa i, en tornar, ja no surt en negreta i es manté al seu lloc", async () => {
    const refresh = deferred();
    respond("/me/notifications", list(), refresh.promise);
    const { user } = renderNotifications();
    await notificationList();

    await user.click(row("Avance de las obras"));

    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/notifications\/31$/);
    const article = await screen.findByRole("article", { name: "Avance de las obras" });
    expect(within(article).getByText("Piso en Girona")).toBeInTheDocument();
    expect(within(article).getByText("7 dic 2026")).toBeInTheDocument();
    // El missatge sencer, amb els salts de línia.
    const message = within(article).getByText(/Esta semana se ha montado el andamio\./);
    expect(message.textContent).toBe(DETAIL.message);
    expect(message).toHaveClass("whitespace-pre-line");
    expect(requested()).toEqual(["/me/notifications", "/me/notifications/31"]);

    await user.click(screen.getByRole("link", { name: "Volver a notificaciones" }));

    // Mentre es torna a demanar la llista, ja es veu llegida i al mateix lloc.
    const links = rows(await notificationList());
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/notifications/31", "/notifications/30", "/notifications/29"]);
    expect(screen.getByText("Avance de las obras")).not.toHaveClass("font-bold");
    expect(within(links[0]).queryByText("Sin leer.")).not.toBeInTheDocument();
    expect(screen.getByText("Licencia de obras concedida")).toHaveClass("font-bold");
    expect(requested()).toEqual(["/me/notifications", "/me/notifications/31", "/me/notifications"]);

    await refresh.resolve(list([item({ is_read: true }), ...ITEMS.slice(1)]));
    expect(screen.getByText("Avance de las obras")).not.toHaveClass("font-bold");
  });

  it("una notificació llegida es pot tornar a obrir", async () => {
    respond("/me/notifications", list([item({ is_read: true }), ...ITEMS.slice(1)]));
    const { user } = renderNotifications("/notifications/31");
    expect(await screen.findByRole("article", { name: "Avance de las obras" })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Volver a notificaciones" }));

    await user.click(within(await notificationList()).getByRole("link", { name: /Avance de las obras/ }));

    expect(await screen.findByRole("article", { name: "Avance de las obras" })).toBeInTheDocument();
    expect(requested()).toEqual(["/me/notifications/31", "/me/notifications", "/me/notifications/31"]);
  });
});

describe("Notificaciones: repartiments rebuts (US08.1)", () => {
  // Dos repartiments de la mateixa oportunitat entre les novetats, en l'ordre del backend.
  const MIXED = [
    distribution(), ITEMS[0], ITEMS[1],
    distribution({ id: 40, amount_cents: 123456, published_at: "2026-12-06T08:00:00Z", is_read: true }), ITEMS[2],
  ];
  const HREFS = ["/notifications/41", "/notifications/31", "/notifications/30", "/notifications/40", "/notifications/29"];

  it("mostra cada repartiment entre les novetats amb l'oportunitat, la data i l'import rebut", async () => {
    respond("/me/notifications", list(MIXED));
    renderNotifications();
    const links = rows(await notificationList());

    expect(links.map((link) => link.getAttribute("href"))).toEqual(HREFS);
    expect(within(links[0]).getByText("Residencial Poblenou – 8 viviendas")).toBeInTheDocument();
    expect(within(links[0]).getByText("Reparto recibido")).toBeInTheDocument();
    expect(links[0]).toHaveTextContent(RECEIVED);
    expect(within(links[0]).getByText("15,50 €").tagName).toBe("STRONG");
    const date = within(links[0]).getByText("8 dic 2026");
    expect(date.tagName).toBe("TIME");
    expect(date).toHaveAttribute("datetime", "2026-12-08T16:00:00Z");
    expect(links[0]).not.toHaveTextContent("null");
    // Els milers es separen també en un import de quatre xifres.
    expect(links[3]).toHaveTextContent("Has recibido 1.234,56 €.");
    // Les novetats es continuen mostrant com abans.
    expect(links[1]).toHaveTextContent("Avance de las obras");
    expect(links[1]).toHaveTextContent("Las obras de rehabilitación han comenzado.");
    expect(links[1]).not.toHaveTextContent("Has recibido");
    expect(requested()).toEqual(["/me/notifications"]);
  });

  it("un repartiment sense llegir surt en negreta i ho diu als lectors de pantalla; un de llegit, no", async () => {
    respond("/me/notifications", list(MIXED));
    renderNotifications();
    const links = rows(await notificationList());

    expect(within(links[0]).getByText("Reparto recibido")).toHaveClass("font-bold");
    expect(within(links[0]).getByText("Sin leer.")).toHaveClass("sr-only");
    expect(within(links[3]).getByText("Reparto recibido")).not.toHaveClass("font-bold");
    expect(within(links[3]).queryByText("Sin leer.")).not.toBeInTheDocument();
  });

  it("en obrir-lo mostra l'oportunitat i l'import rebut i, en tornar, ja surt llegit al seu lloc", async () => {
    const refresh = deferred();
    respond("/me/notifications", list(MIXED), refresh.promise);
    respond("/me/notifications/41", DISTRIBUTION_DETAIL);
    const { user } = renderNotifications();

    await user.click(rows(await notificationList())[0]);

    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/notifications\/41$/);
    const article = await screen.findByRole("article", { name: "Reparto recibido" });
    expect(within(article).getByText("Residencial Poblenou – 8 viviendas")).toBeInTheDocument();
    expect(within(article).getByText("8 dic 2026")).toBeInTheDocument();
    expect(article).toHaveTextContent(RECEIVED);
    expect(within(article).getByText("15,50 €").tagName).toBe("STRONG");
    expect(article).not.toHaveTextContent("null");
    expect(requested()).toEqual(["/me/notifications", "/me/notifications/41"]);

    await user.click(screen.getByRole("link", { name: "Volver a notificaciones" }));

    // Mentre es torna a demanar la llista, ja es veu llegit i al mateix lloc.
    const links = rows(await notificationList());
    expect(links.map((link) => link.getAttribute("href"))).toEqual(HREFS);
    expect(within(links[0]).getByText("Reparto recibido")).not.toHaveClass("font-bold");
    expect(within(links[0]).queryByText("Sin leer.")).not.toBeInTheDocument();
    expect(screen.getByText("Avance de las obras")).toHaveClass("font-bold");
    expect(requested()).toEqual(["/me/notifications", "/me/notifications/41", "/me/notifications"]);

    await refresh.resolve(list([distribution({ is_read: true }), ...MIXED.slice(1)]));
    expect(within(rows(await notificationList())[0]).getByText("Reparto recibido")).not.toHaveClass("font-bold");
  });
});

describe("Notificaciones: sense notificacions (US05.3 c6)", () => {
  it("mostra el missatge i el text informatiu", async () => {
    respond("/me/notifications", { unread_count: 0, notifications: [] });
    renderNotifications();

    expect(await screen.findByRole("heading", { name: "Todavía no tienes notificaciones." })).toBeInTheDocument();
    expect(screen.getByText("Aquí aparecerán las novedades de las oportunidades en las que has invertido.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Notificaciones" })).not.toBeInTheDocument();
  });
});

describe("Notificaciones: càrrega i errors de la llista", () => {
  it("mostra l'estat de càrrega fins que arriba la llista", async () => {
    const response = deferred();
    respond("/me/notifications", response.promise);
    renderNotifications();

    expect(screen.getByRole("status")).toHaveTextContent("Cargando tus notificaciones…");
    await response.resolve(list());

    expect(await notificationList()).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("mostra un error recuperable i torna a demanar la llista en reintentar", async () => {
    respond("/me/notifications", new ApiError("Service unavailable", 503, null), list());
    const { user } = renderNotifications();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No se han podido cargar tus notificaciones.");
    await user.click(within(alert).getByRole("button", { name: "Reintentar" }));

    expect(await notificationList()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(requested()).toEqual(["/me/notifications", "/me/notifications"]);
  });

  it("amb la sessió caducada no mostra cap error: SessionManager porta al login", async () => {
    respond("/me/notifications", new ApiError("Invalid or missing session", 401, null));
    renderNotifications();

    await vi.waitFor(() => expect(useNotificationStore.getState().status).toBe("error"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("Notificaciones: càrrega i errors del detall", () => {
  it("mostra l'estat de càrrega fins que arriba la novetat", async () => {
    const response = deferred();
    respond("/me/notifications/31", response.promise);
    renderNotifications("/notifications/31");

    expect(screen.getByRole("status")).toHaveTextContent("Cargando la notificación…");
    await response.resolve(DETAIL);

    expect(await screen.findByRole("article", { name: "Avance de las obras" })).toBeInTheDocument();
  });

  it("mostra un error recuperable i torna a demanar la novetat en reintentar", async () => {
    respond("/me/notifications/31", new TypeError("Failed to fetch"), DETAIL);
    const { user } = renderNotifications("/notifications/31");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No se ha podido cargar la notificación.");
    await user.click(within(alert).getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("article", { name: "Avance de las obras" })).toBeInTheDocument();
    expect(requested()).toEqual(["/me/notifications/31", "/me/notifications/31"]);
  });

  it("una notificació que no existeix o és d'un altre usuari es mostra com a no disponible, sense reintentar", async () => {
    respond("/me/notifications/99", new ApiError("Notification not found", 404, null));
    renderNotifications("/notifications/99");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Esta notificación no existe o no está disponible.");
    expect(within(alert).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a notificaciones" })).toHaveAttribute("href", "/notifications");
  });

  it.each(["abc", "0", "-3", "31.5"])("una adreça amb l'identificador «%s» no demana res al backend", (id) => {
    renderNotifications(`/notifications/${id}`);

    expect(screen.getByRole("alert")).toHaveTextContent("Esta notificación no existe o no está disponible.");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });
});

describe("Notificaciones: privacitat entre comptes (US05.3 c5)", () => {
  it("en canviar de compte no es veuen les notificacions de l'anterior mentre carreguen les noves", async () => {
    const otherList = deferred();
    respond("/me/notifications", list(), otherList.promise);
    renderNotifications();
    expect(within(await notificationList()).getByText("Avance de las obras")).toBeInTheDocument();

    act(() => useAuthStore.setState({ active_account: other }));

    expect(screen.queryByRole("list", { name: "Notificaciones" })).not.toBeInTheDocument();
    expect(screen.queryByText("Avance de las obras")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando tus notificaciones…");
    await otherList.resolve({ unread_count: 0, notifications: [] });
    expect(await screen.findByRole("heading", { name: "Todavía no tienes notificaciones." })).toBeInTheDocument();
  });

  it("en sortir de «Notificaciones» les descarta", async () => {
    const { unmount } = renderNotifications();
    await notificationList();

    unmount();

    expect(useNotificationStore.getState()).toMatchObject({ status: "idle", notifications: null, notification: null });
  });
});
