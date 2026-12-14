import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RequireAuth from "../src/components/RequireAuth";
import ModerationPanelPage from "../src/pages/moderation/ModerationPanelPage";
import PendingAcquisitionsPage from "../src/pages/moderation/PendingAcquisitionsPage";
import PendingReviewsPage from "../src/pages/moderation/PendingReviewsPage";
import { ApiError, fintechGet } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import { MODERATION_ERROR, useModerationStore, type ModerationSummary } from "../src/store/useModerationStore";

// Pàgines, guarda de rutes i store reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const get = vi.mocked(fintechGet);

const moderator = { id: 3, email: "moderador@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: true };
const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: false };

// L'exemple del mockup: dues revisions, una adquisició i una campanya fallida, barrejades. El backend
// encara envia les campanyes fallides, però la secció està oculta.
const MOCKUP: ModerationSummary = {
  pending_review_count: 2,
  pending_acquisitions_count: 1,
  failed_campaigns_count: 1,
  activities: [
    { opportunity_id: 7, title: "Piso en Girona", opportunity_type: "real_estate", activity_type: "pending_review" },
    { opportunity_id: 8, title: "Local en Madrid", opportunity_type: "real_estate", activity_type: "pending_acquisition" },
    { opportunity_id: 44, title: "Expansión de BioPack", opportunity_type: "equity", activity_type: "failed_campaign" },
    { opportunity_id: 9, title: "Viviendas en Tarragona", opportunity_type: "real_estate", activity_type: "pending_review" },
  ],
};

const EMPTY: ModerationSummary = { pending_review_count: 0, pending_acquisitions_count: 0, failed_campaigns_count: 0, activities: [] };

let response: ModerationSummary | Error;

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderAt = (path = "/moderation") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/moderation" element={<RequireAuth moderator><ModerationPanelPage /></RequireAuth>} />
        <Route path="/moderation/reviews" element={<RequireAuth moderator><PendingReviewsPage /></RequireAuth>} />
        <Route path="/moderation/acquisitions" element={<RequireAuth moderator><PendingAcquisitionsPage /></RequireAuth>} />
        <Route path="/my-data" element={<h1>Mi espacio simulado</h1>} />
        <Route path="/login" element={<h1>Iniciar sesión</h1>} />
        <Route path="/" element={<h1>Inicio</h1>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const user = () => userEvent.setup({ delay: null });
const path = () => screen.getByLabelText("Ruta actual");
const sections = () => within(screen.getByRole("list", { name: "Secciones de moderación" }));
const box = (title: string) => sections().getByRole("link", { name: new RegExp(`^${title}`) });
const activities = () => within(screen.getByRole("region", { name: "Actividades pendientes" }));

beforeEach(() => {
  vi.resetAllMocks();
  useModerationStore.setState(useModerationStore.getInitialState(), true);
  useAuthStore.setState({ ...useAuthStore.getInitialState(), active_account: moderator, sessionChecked: true });
  response = MOCKUP;
  get.mockImplementation(async (url: string) => {
    // Les llistes de cada secció, buides.
    if (url === "/moderation/opportunities/pending" || url === "/moderation/acquisitions") return [];
    if (url !== "/moderation/summary") throw new Error(`Petició inesperada: ${url}`);
    if (response instanceof Error) throw response;
    return response;
  });
});

describe("Panel de moderación: pantalla principal", () => {
  it("mostra el títol, el subtítol i «Volver a Mi espacio»", async () => {
    renderAt();

    expect(screen.getByRole("heading", { level: 1, name: "Panel de moderación" })).toBeInTheDocument();
    expect(screen.getByText("Consulta y gestiona las oportunidades que requieren tu atención.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a Mi espacio" })).toBeInTheDocument();
    await activities().findByText("Piso en Girona");
  });

  it("mostra les caixes, en ordre, amb el recompte de cada secció, sense «Campañas fallidas»", async () => {
    renderAt();
    await activities().findByText("Piso en Girona");

    expect(sections().getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Pendientes de revisión2",
      "Adquisiciones pendientes1",
    ]);
    expect(screen.queryByText(/Campañas fallidas/)).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/moderation/summary", expect.anything());
  });

  it("«Actividades pendientes» barreja les categories i identifica l'oportunitat i el tipus", async () => {
    renderAt();
    await activities().findByText("Piso en Girona");

    expect(activities().getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Piso en GironaPendiente de revisión",
      "Local en MadridAdquisición pendiente",
      "Viviendas en TarragonaPendiente de revisión",
    ]);
  });

  it("«Actividades pendientes» no mostra les campanyes fallides", async () => {
    renderAt();
    await activities().findByText("Piso en Girona");

    expect(activities().queryByText("Expansión de BioPack")).not.toBeInTheDocument();
    expect(activities().queryByText("Campaña fallida")).not.toBeInTheDocument();
  });

  it("amb només campanyes fallides, «Actividades pendientes» mostra que no n'hi ha cap", async () => {
    response = { ...EMPTY, failed_campaigns_count: 1, activities: [MOCKUP.activities[2]] };
    renderAt();

    expect(await activities().findByText("No hay tareas pendientes de moderación.")).toBeInTheDocument();
  });

  it("no mostra cap recompte total redundant", async () => {
    renderAt();
    await activities().findByText("Piso en Girona");

    expect(screen.queryByText("3")).not.toBeInTheDocument();
  });
});

describe("Panel de moderación: sense tasques pendents", () => {
  it("les caixes mostren 0 i «Actividades pendientes» mostra el missatge", async () => {
    response = EMPTY;
    renderAt();

    expect(await activities().findByText("No hay tareas pendientes de moderación.")).toBeInTheDocument();
    expect(sections().getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Pendientes de revisión0",
      "Adquisiciones pendientes0",
    ]);
  });

  it("es pot continuar accedint a les seccions", async () => {
    const u = user();
    response = EMPTY;
    renderAt();
    await activities().findByText("No hay tareas pendientes de moderación.");

    await u.click(box("Pendientes de revisión"));

    expect(screen.getByRole("heading", { level: 1, name: "Pendientes de revisión" })).toBeInTheDocument();
  });
});

describe("Panel de moderación: navegació", () => {
  it.each([
    ["Pendientes de revisión", "/moderation/reviews"],
    ["Adquisiciones pendientes", "/moderation/acquisitions"],
  ])("la caixa «%s» porta a la seva llista", async (title, to) => {
    const u = user();
    renderAt();
    await activities().findByText("Piso en Girona");

    await u.click(box(title));

    expect(path()).toHaveTextContent(new RegExp(`^${to}$`));
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
  });

  it.each([
    ["Piso en Girona", "/moderation/reviews"],
    ["Local en Madrid", "/moderation/acquisitions"],
  ])("l'activitat «%s» porta a la llista de la seva secció", async (title, to) => {
    const u = user();
    renderAt();

    await u.click(await activities().findByRole("link", { name: new RegExp(`^${title}`) }));

    expect(path()).toHaveTextContent(new RegExp(`^${to}$`));
  });

  it("«Volver a Mi espacio» torna a «Mi espacio»", async () => {
    const u = user();
    renderAt();

    await u.click(screen.getByRole("link", { name: "Volver a Mi espacio" }));

    expect(screen.getByRole("heading", { name: "Mi espacio simulado" })).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/my-data$/);
  });

  it("des d'una llista, «Volver al panel» torna al panell", async () => {
    const u = user();
    renderAt("/moderation/reviews");

    await u.click(screen.getByRole("link", { name: "Volver al panel" }));

    expect(screen.getByRole("heading", { level: 1, name: "Panel de moderación" })).toBeInTheDocument();
  });
});

describe("Panel de moderación: càrrega i errors", () => {
  it("mentre carrega no mostra cap recompte", () => {
    get.mockReturnValue(new Promise(() => {}));
    renderAt();

    expect(screen.getByText("Cargando las tareas de moderación…")).toBeInTheDocument();
    expect(sections().getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Pendientes de revisión",
      "Adquisiciones pendientes",
    ]);
  });

  it("si falla, mostra l'error i «Reintentar», sense mostrar 0 falsos, i les seccions continuen accessibles", async () => {
    const u = user();
    response = new ApiError("Internal Server Error", 500, null);
    renderAt();

    expect(await screen.findByRole("alert")).toHaveTextContent(MODERATION_ERROR);
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(box("Pendientes de revisión")).toHaveTextContent(/^Pendientes de revisión$/);

    response = MOCKUP;
    await u.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await activities().findByText("Piso en Girona")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("si el backend no reconeix el compte com a moderador (403), mostra que no té permisos", async () => {
    response = new ApiError("Moderator required", 403, null);
    renderAt();

    expect(await screen.findByRole("heading", { name: "No tienes permisos para acceder a esta sección." })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Secciones de moderación" })).not.toBeInTheDocument();
  });
});

describe("Panel de moderación: permisos", () => {
  it.each(["/moderation", "/moderation/reviews", "/moderation/acquisitions"])(
    "un compte que no és moderador no pot consultar %s",
    (route) => {
      useAuthStore.setState({ active_account: investor });
      renderAt(route);

      expect(screen.getByRole("heading", { name: "No tienes permisos para acceder a esta sección." })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Panel de moderación" })).not.toBeInTheDocument();
      expect(get).not.toHaveBeenCalled();
    },
  );

  it.each(["/moderation", "/moderation/reviews"])("sense sessió, %s porta a l'inici de sessió", (route) => {
    useAuthStore.setState({ active_account: null });
    renderAt(route);

    expect(screen.getByRole("heading", { name: "Iniciar sesión" })).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/login$/);
    expect(get).not.toHaveBeenCalled();
  });
});
