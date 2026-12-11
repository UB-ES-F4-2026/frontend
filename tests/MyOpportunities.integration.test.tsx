import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SessionManager from "../src/components/SessionManager";
import MyOpportunitiesPage from "../src/pages/my-opportunities/MyOpportunitiesPage";
import { useAuthStore } from "../src/store/useAuthStore";
import { useOpportunityStore } from "../src/store/useOpportunityStore";

const fetchMock = vi.fn();
const promoter = { id: 2, email: "promotora@example.com", created_at: "2026-11-23T10:00:00Z", is_promoter: true };
const opportunities = {
  summary: { committed_cents: 4_510_000, published_count: 1, in_funding_count: 1, pending_review_count: 0 },
  opportunities: [{
    id: 7,
    title: "Piso en Girona",
    type: "real_estate",
    funding_status: "in_funding",
    target_amount_cents: 7_200_000,
    committed_cents: 4_510_000,
    investors_count: 14,
    deadline: "2027-12-15T22:59:00Z",
    date_published: "2026-11-02T09:00:00Z",
    created_at: "2026-11-02T09:00:00Z",
    is_public: true,
    can_publish_announcements: true,
  }],
};

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json" },
});

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useAuthStore.setState({ active_account: promoter, sessionChecked: true });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

const page = () => render(<MemoryRouter><MyOpportunitiesPage /></MemoryRouter>);

describe("Mis oportunidades: integración de página, store y API", () => {
  it("consulta las oportunidades del promotor mediante el cliente HTTP real", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === "/api/me/opportunities") return Promise.resolve(jsonResponse(opportunities));
      if (url === "/api/promotingentity") return Promise.resolve(jsonResponse([{ user_id: 2, legal_name: "Promociones Ejemplo SL" }]));
      throw new Error(`Petición inesperada: ${url}`);
    });

    page();

    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/me/opportunities", expect.objectContaining({
      method: "GET",
      credentials: "include",
    }));
    expect(fetchMock).toHaveBeenCalledWith("/api/promotingentity", expect.objectContaining({
      method: "GET",
      credentials: "include",
    }));
  });

  it("muestra un error recuperable y vuelve a cargar la lista al reintentar", async () => {
    let fails = true;
    fetchMock.mockImplementation((url: string) => {
      if (url === "/api/promotingentity") return Promise.resolve(jsonResponse([{ user_id: 2, legal_name: "Promociones Ejemplo SL" }]));
      if (url === "/api/me/opportunities") {
        return Promise.resolve(fails
          ? jsonResponse({ detail: "Service unavailable" }, 503)
          : jsonResponse(opportunities));
      }
      throw new Error(`Petición inesperada: ${url}`);
    });
    const user = userEvent.setup({ delay: null });

    page();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar tus oportunidades.");
    fails = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/me/opportunities")).toHaveLength(2);
  });
});

describe("Publicar novedad: integración de formulario, store y API (US06.3)", () => {
  const TITLE = "Avance de las obras";
  const MESSAGE = "Las obras de rehabilitación han comenzado.";
  const announcement = { id: 12, opportunity_id: 7, title: TITLE, message: MESSAGE, published_at: "2026-12-07T18:42:10.123456Z" };

  // Responde a la carga de la página y delega el POST de la novedad en `publish`.
  const serve = (publish: (init: RequestInit) => Promise<Response>) => {
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      if (url === "/api/me/opportunities") return Promise.resolve(jsonResponse(opportunities));
      if (url === "/api/promotingentity") return Promise.resolve(jsonResponse([{ user_id: 2, legal_name: "Promociones Ejemplo SL" }]));
      if (url === "/api/opportunities/7/announcements") return publish(init);
      throw new Error(`Petición inesperada: ${url}`);
    });
  };
  const publishCalls = () => fetchMock.mock.calls.filter(([url]) => url === "/api/opportunities/7/announcements");

  const openAndFill = async (user: ReturnType<typeof userEvent.setup>) => {
    page();
    await user.click(await screen.findByRole("button", { name: "Publicar novedad en Piso en Girona" }));
    await user.type(screen.getByRole("textbox", { name: /Título/ }), TITLE);
    await user.type(screen.getByRole("textbox", { name: /Mensaje/ }), MESSAGE);
  };

  it("envía un único POST con el título y el mensaje, bloquea el formulario y vuelve a la lista con el aviso", async () => {
    let respond!: (response: Response) => void;
    serve(() => new Promise((resolve) => { respond = resolve; }));
    const user = userEvent.setup({ delay: null });
    await openAndFill(user);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(screen.getByRole("form", { name: "Publicar novedad" })).toHaveAttribute("aria-busy", "true");
    await user.keyboard("{Enter}");
    expect(publishCalls()).toHaveLength(1);
    const [, init] = publishCalls()[0];
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({ title: TITLE, message: MESSAGE });

    respond(jsonResponse(announcement, 201));

    expect(await screen.findByText("Novedad publicada correctamente.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Publicar no cambia la oportunidad: la lista no se vuelve a pedir.
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/me/opportunities")).toHaveLength(1);
  });

  it("un error del backend conserva el texto y el mismo formulario se puede reenviar", async () => {
    let fails = true;
    serve(() => Promise.resolve(fails
      ? jsonResponse({ detail: "Opportunity does not accept announcements" }, 409)
      : jsonResponse(announcement, 201)));
    const user = userEvent.setup({ delay: null });
    await openAndFill(user);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent(
      "No se ha podido publicar la novedad. Inténtalo de nuevo.",
    );
    expect(screen.getByRole("textbox", { name: /Título/ })).toHaveValue(TITLE);
    expect(screen.getByRole("textbox", { name: /Mensaje/ })).toHaveValue(MESSAGE);

    fails = false;
    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(await screen.findByText("Novedad publicada correctamente.")).toBeInTheDocument();
    expect(publishCalls()).toHaveLength(2);
  });

  it("con la sesión caducada (401) lleva al inicio de sesión sin mostrar ningún error", async () => {
    fetchMock.mockImplementation((url: string) => {
      // Comprobación inicial de SessionManager: la cookie aún era válida al cargar.
      if (url === "/api/auth/me") return Promise.resolve(jsonResponse(promoter));
      if (url === "/api/me/opportunities") return Promise.resolve(jsonResponse(opportunities));
      if (url === "/api/promotingentity") return Promise.resolve(jsonResponse([{ user_id: 2, legal_name: "Promociones Ejemplo SL" }]));
      if (url === "/api/opportunities/7/announcements") {
        return Promise.resolve(jsonResponse({ detail: "Invalid or missing session" }, 401));
      }
      throw new Error(`Petición inesperada: ${url}`);
    });
    const user = userEvent.setup({ delay: null });
    // La misma composición que src/main.tsx: SessionManager dentro del router.
    render(
      <MemoryRouter initialEntries={["/my-opportunities"]}>
        <SessionManager />
        <Routes>
          <Route path="/my-opportunities" element={<MyOpportunitiesPage />} />
          <Route path="/login" element={<h1>Inicio de sesión simulado</h1>} />
        </Routes>
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole("button", { name: "Publicar novedad en Piso en Girona" }));
    await user.type(screen.getByRole("textbox", { name: /Título/ }), TITLE);
    await user.type(screen.getByRole("textbox", { name: /Mensaje/ }), MESSAGE);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(await screen.findByRole("heading", { name: "Inicio de sesión simulado" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("No se ha podido publicar la novedad. Inténtalo de nuevo.")).not.toBeInTheDocument();
    expect(useAuthStore.getState().active_account).toBeNull();
    expect(publishCalls()).toHaveLength(1);
  });

  it("un 422 de FastAPI marca el campo indicado en `loc`", async () => {
    serve(() => Promise.resolve(jsonResponse({
      detail: [{ type: "string_too_short", loc: ["body", "title"], msg: "String should have at least 1 character", input: "" }],
    }, 422)));
    const user = userEvent.setup({ delay: null });
    await openAndFill(user);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(await screen.findByText("Este campo es obligatorio.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Título/ })).toHaveAccessibleDescription("Este campo es obligatorio.");
    expect(screen.getByRole("textbox", { name: /Mensaje/ })).toHaveValue(MESSAGE);
  });
});
