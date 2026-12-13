import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import SessionManager from "../src/components/SessionManager";
import { useAuthStore } from "../src/store/useAuthStore";
import { useNotificationStore } from "../src/store/useNotificationStore";
import { useProfileStore } from "../src/store/useProfileStore";

// La mateixa composició que src/main.tsx (SessionManager + App) amb stores, router i servei HTTP
// reals. Només se simula fetch: cada test declara les rutes que el backend respondria.
type Handler = () => Promise<Response>;
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json" },
});
const reply = (body: unknown, status = 200): Handler => () => Promise.resolve(json(body, status));
// Respostes successives de la mateixa ruta; una petició de més fa fallar la consulta.
const inOrder = (...handlers: Handler[]): Handler => {
  let next = 0;
  return () => handlers[next++]?.() ?? Promise.reject(new Error("Resposta no prevista"));
};
// Resposta que el test allibera quan vol, per observar l'estat de càrrega.
const deferred = () => {
  let finish!: (response: Response) => void;
  const promise = new Promise<Response>((resolve) => { finish = resolve; });
  return { handler: (() => promise) as Handler, resolve: (response: Response) => act(async () => { finish(response); }) };
};
const serve = (routes: Record<string, Handler>) => fetchMock.mockImplementation((url, init) => {
  const handler = routes[`${init?.method} ${url}`];
  return handler ? handler() : Promise.reject(new Error(`Petició inesperada: ${init?.method} ${url}`));
});
const requests = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${url}`);

// Forma real de UserMeRead (backend: app/schemas/auth.py) d'un inversor sense entitat.
const ME = {
  id: 1, email: "inversora@example.com", first_name: "Inés", last_name: "Vidal", phone: "+34612345678",
  created_at: "2026-10-27T10:00:00Z", is_promoter: false, is_moderator: false, entity: null,
  has_pending_moderation: false,
};
// Formes reals de NotificationsRead i NotificationDetailRead (backend: app/schemas/notification.py):
// cada notificació porta els camps de novetat i de repartiment, amb null els que no són del seu tipus.
const item = (overrides: Record<string, unknown> = {}) => ({
  id: 31, type: "announcement", opportunity_id: 7, opportunity_title: "Piso en Girona", title: "Avance de las obras",
  preview: "Las obras de rehabilitación han comenzado. Os informaremos de los próximos avances.", amount_cents: null,
  published_at: "2026-12-07T18:42:10.123456Z", is_read: false, ...overrides,
});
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
    preview: "Hemos completado la primera fase del proyecto.", published_at: "2026-12-05T18:00:00Z", is_read: true,
  }),
];
const list = (notifications = ITEMS) => ({
  unread_count: notifications.filter((notification) => !notification.is_read).length,
  notifications,
});
const DETAIL = {
  id: 31, type: "announcement", opportunity_id: 7, opportunity_title: "Piso en Girona", title: "Avance de las obras",
  message: "Las obras de rehabilitación han comenzado. Os informaremos de los próximos avances.", amount_cents: null,
  published_at: "2026-12-07T18:42:10.123456Z", is_read: true,
};
const DISTRIBUTION_DETAIL = {
  id: 41, type: "distribution", opportunity_id: 34, opportunity_title: "Residencial Poblenou – 8 viviendas",
  title: null, message: null, amount_cents: 1550, published_at: "2026-12-08T16:00:00Z", is_read: true,
};
const NO_SESSION = reply({ detail: "Invalid or missing session" }, 401);

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  // reset() també avorta les consultes pendents i invalida les respostes tardanes d'un test anterior.
  useNotificationStore.getState().reset();
  useNotificationStore.setState(useNotificationStore.getInitialState(), true);
  useProfileStore.getState().reset();
  useProfileStore.setState(useProfileStore.getInitialState(), true);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const renderApp = (path = "/notifications") => {
  render(<MemoryRouter initialEntries={[path]}><SessionManager /><App /></MemoryRouter>);
  return { user: userEvent.setup({ delay: null }) };
};
const tabBar = () => within(screen.getByRole("navigation", { name: "Secciones de Mi espacio" }));
const tabNames = () => tabBar().getAllByRole("link").map((link) => link.textContent);
const notificationList = () => screen.findByRole("list", { name: "Notificaciones" });

describe("Notificaciones: GET /api/me/notifications amb el client HTTP real", () => {
  it("la pestanya «Notificaciones» de «Mi espacio» obre la llista i queda seleccionada (US05.3 c1 i c2)", async () => {
    const notifications = deferred();
    serve({ "GET /api/auth/me": reply(ME), "GET /api/me/notifications": notifications.handler });
    const { user } = renderApp("/my-data");
    await screen.findByRole("region", { name: "Datos personales" });

    expect(tabNames()).toEqual(["Mis datos", "Mi saldo", "Mis inversiones", "Oportunidades guardadas", "Notificaciones"]);
    await user.click(tabBar().getByRole("link", { name: "Notificaciones" }));

    expect(screen.getByRole("heading", { level: 1, name: "Notificaciones" })).toBeInTheDocument();
    expect(screen.getByText("Consulta las novedades de las oportunidades en las que has invertido.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Mi espacio" })).toBeInTheDocument();
    expect(tabBar().getByRole("link", { name: "Notificaciones" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("status")).toHaveTextContent("Cargando tus notificaciones…");
    expect(requests()).toEqual(["GET /api/auth/me", "GET /api/auth/me", "GET /api/me/notifications"]);
    const [, init] = fetchMock.mock.calls[2];
    expect(init?.credentials).toBe("include");
    expect(init?.body).toBeUndefined();

    await notifications.resolve(json(list()));
    const links = within(await notificationList()).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/notifications/31", "/notifications/30", "/notifications/29"]);
    expect(links[0]).toHaveTextContent("Piso en Girona");
    expect(links[0]).toHaveTextContent("7 dic 2026");
    expect(links[0]).toHaveTextContent("Las obras de rehabilitación han comenzado.");
  });

  it("obrir una notificació la llegeix al backend; en tornar ja no surt en negreta i es pot tornar a obrir (US05.3 c8, c9 i c10)", async () => {
    serve({
      "GET /api/auth/me": reply(ME),
      "GET /api/me/notifications": inOrder(
        reply(list()),
        reply(list([item({ is_read: true }), ...ITEMS.slice(1)])),
        reply(list([item({ is_read: true }), ...ITEMS.slice(1)])),
      ),
      "GET /api/me/notifications/31": reply(DETAIL),
    });
    const { user } = renderApp();
    await notificationList();
    expect(screen.getByText("Avance de las obras")).toHaveClass("font-bold");

    await user.click(screen.getByRole("link", { name: /Avance de las obras/ }));

    const article = await screen.findByRole("article", { name: "Avance de las obras" });
    expect(article).toHaveTextContent(DETAIL.message);
    // El detall és dins de «Mi espacio» i la pestanya continua seleccionada.
    expect(tabBar().getByRole("link", { name: "Notificaciones" })).toHaveAttribute("aria-current", "page");
    expect(requests()).toEqual(["GET /api/auth/me", "GET /api/me/notifications", "GET /api/me/notifications/31"]);

    await user.click(screen.getByRole("link", { name: "Volver a notificaciones" }));
    const links = within(await notificationList()).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/notifications/31", "/notifications/30", "/notifications/29"]);
    expect(screen.getByText("Avance de las obras")).not.toHaveClass("font-bold");
    expect(screen.getByText("Licencia de obras concedida")).toHaveClass("font-bold");

    await user.click(links[0]);
    expect(await screen.findByRole("article", { name: "Avance de las obras" })).toBeInTheDocument();
    expect(requests()).toEqual([
      "GET /api/auth/me", "GET /api/me/notifications", "GET /api/me/notifications/31",
      "GET /api/me/notifications", "GET /api/me/notifications/31",
    ]);
  });

  it("un repartiment rebut surt amb les novetats; obrir-lo el llegeix al backend i mostra l'oportunitat i l'import (US08.1)", async () => {
    const read = distribution({ is_read: true });
    serve({
      "GET /api/auth/me": reply(ME),
      "GET /api/me/notifications": inOrder(reply(list([distribution(), ...ITEMS])), reply(list([read, ...ITEMS]))),
      "GET /api/me/notifications/41": reply(DISTRIBUTION_DETAIL),
    });
    const { user } = renderApp();

    const links = within(await notificationList()).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/notifications/41", "/notifications/31", "/notifications/30", "/notifications/29",
    ]);
    expect(links[0]).toHaveTextContent("Residencial Poblenou – 8 viviendas");
    expect(links[0]).toHaveTextContent("8 dic 2026");
    expect(links[0]).toHaveTextContent("Reparto recibido");
    expect(links[0]).toHaveTextContent("Has recibido 15,50 €. El importe ya forma parte de tu saldo disponible.");
    expect(links[1]).toHaveTextContent("Avance de las obras");
    expect(within(links[0]).getByText("Reparto recibido")).toHaveClass("font-bold");

    await user.click(links[0]);

    const article = await screen.findByRole("article", { name: "Reparto recibido" });
    expect(article).toHaveTextContent("Residencial Poblenou – 8 viviendas");
    expect(article).toHaveTextContent("Has recibido 15,50 €. El importe ya forma parte de tu saldo disponible.");
    expect(tabBar().getByRole("link", { name: "Notificaciones" })).toHaveAttribute("aria-current", "page");

    await user.click(screen.getByRole("link", { name: "Volver a notificaciones" }));
    const updated = within(await notificationList()).getAllByRole("link");
    expect(within(updated[0]).getByText("Reparto recibido")).not.toHaveClass("font-bold");
    expect(within(updated[0]).queryByText("Sin leer.")).not.toBeInTheDocument();
    expect(screen.getByText("Avance de las obras")).toHaveClass("font-bold");
    expect(requests()).toEqual([
      "GET /api/auth/me", "GET /api/me/notifications", "GET /api/me/notifications/41", "GET /api/me/notifications",
    ]);
  });

  it("un compte sense notificacions veu l'estat buit (US05.3 c6)", async () => {
    serve({ "GET /api/auth/me": reply(ME), "GET /api/me/notifications": reply({ unread_count: 0, notifications: [] }) });
    renderApp();

    expect(await screen.findByRole("heading", { name: "Todavía no tienes notificaciones." })).toBeInTheDocument();
    expect(screen.getByText("Aquí aparecerán las novedades de las oportunidades en las que has invertido.")).toBeInTheDocument();
  });

  it("mostra un error recuperable i torna a demanar la llista en reintentar", async () => {
    serve({
      "GET /api/auth/me": reply(ME),
      "GET /api/me/notifications": inOrder(reply({ detail: "Service unavailable" }, 503), reply(list())),
    });
    const { user } = renderApp();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No se han podido cargar tus notificaciones.");
    expect(tabBar().getByRole("link", { name: "Notificaciones" })).toHaveAttribute("aria-current", "page");
    await user.click(within(alert).getByRole("button", { name: "Reintentar" }));

    expect(await notificationList()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(requests()).toEqual(["GET /api/auth/me", "GET /api/me/notifications", "GET /api/me/notifications"]);
  });

  it("una notificació d'un altre usuari (404) no es mostra (US05.3 c5)", async () => {
    serve({
      "GET /api/auth/me": reply(ME),
      "GET /api/me/notifications/77": reply({ detail: "Notification not found" }, 404),
    });
    renderApp("/notifications/77");

    expect(await screen.findByRole("alert")).toHaveTextContent("Esta notificación no existe o no está disponible.");
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(requests()).toEqual(["GET /api/auth/me", "GET /api/me/notifications/77"]);
  });

  it.each(["/notifications", "/notifications/31"])(
    "un visitant a %s va al login sense demanar cap notificació (US05.3 c7)",
    async (path) => {
      serve({ "GET /api/auth/me": NO_SESSION });
      renderApp(path);

      expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Notificaciones" })).not.toBeInTheDocument();
      expect(requests()).toEqual(["GET /api/auth/me"]);
    },
  );

  it("si la sessió caduca en demanar la llista, porta al login sense mostrar cap error", async () => {
    // La resposta s'allibera dins d'act: la redirecció no depèn de la càrrega de la màquina.
    const notifications = deferred();
    serve({ "GET /api/auth/me": reply(ME), "GET /api/me/notifications": notifications.handler });
    renderApp();
    expect(await screen.findByText("Cargando tus notificaciones…")).toBeInTheDocument();

    await notifications.resolve(json({ detail: "Invalid or missing session" }, 401));

    expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
    expect(useAuthStore.getState().active_account).toBeNull();
    expect(screen.queryByText("No se han podido cargar tus notificaciones.")).not.toBeInTheDocument();
  });
});
