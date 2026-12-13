import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RequireAuth from "../src/components/RequireAuth";
import ModerationPanelPage from "../src/pages/moderation/ModerationPanelPage";
import PendingAcquisitionsPage from "../src/pages/moderation/PendingAcquisitionsPage";
import { ApiError, fintechGet, fintechPost } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import {
  ACQUISITION_ALREADY_COMPLETED,
  ACQUISITION_COMPLETED,
  ACQUISITION_FAILED,
  useModerationStore,
  type PendingAcquisition,
} from "../src/store/useModerationStore";

// Pàgines, guarda de rutes i store reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const post = vi.mocked(fintechPost);

const moderator = { id: 3, email: "moderador@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: true };

const GIRONA: PendingAcquisition = { id: 7, title: "Piso en Girona", type: "real_estate", target_amount_cents: 300_000_00, committed_cents: 300_000_00 };
const BIOPACK: PendingAcquisition = { id: 44, title: "Expansión BioPack", type: "equity", target_amount_cents: 150_000_00, committed_cents: 150_000_00 };

// Backend simulat: les adquisicions pendents; el resum del panell en surt.
let server: { pending: PendingAcquisition[] };

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/moderation/acquisitions"]}>
      <Routes>
        <Route path="/moderation/acquisitions" element={<RequireAuth moderator quiet><PendingAcquisitionsPage /></RequireAuth>} />
        <Route path="/moderation" element={<RequireAuth moderator><ModerationPanelPage /></RequireAuth>} />
        <Route path="/" element={<h1>Inicio</h1>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const user = () => userEvent.setup({ delay: null });
type User = ReturnType<typeof user>;

const rowOf = (title: string) => screen.getByText(title).closest("tr") as HTMLElement;
// Amb el diàleg obert, la pàgina de sota queda fora de l'arbre d'accessibilitat: `hidden` la consulta igualment.
const completeButton = (title: string, hidden = false) =>
  within(rowOf(title)).getByRole("button", { name: "Completar adquisición", hidden });
const dialog = () => screen.getByRole("alertdialog");
const confirmButton = () => within(dialog()).getByRole("button", { name: /Confirmar adquisición|Completando/ });

// Obre el diàleg i confirma l'operació externa.
const complete = async (u: User, title: string) => {
  await u.click(completeButton(title));
  await u.click(within(dialog()).getByRole("checkbox", { name: "He verificado que la operación externa se ha completado." }));
  await u.click(confirmButton());
};

beforeEach(() => {
  vi.resetAllMocks();
  useModerationStore.setState(useModerationStore.getInitialState(), true);
  useAuthStore.setState({ ...useAuthStore.getInitialState(), active_account: moderator, sessionChecked: true });
  server = { pending: [GIRONA, BIOPACK] };
  get.mockImplementation(async (url: string) => {
    if (url === "/moderation/acquisitions") return [...server.pending];
    if (url === "/moderation/summary") {
      return {
        pending_review_count: 0,
        pending_acquisitions_count: server.pending.length,
        failed_campaigns_count: 0,
        activities: server.pending.map((item) => ({
          opportunity_id: item.id, title: item.title, opportunity_type: item.type, activity_type: "pending_acquisition",
        })),
      };
    }
    throw new Error(`Petició inesperada: ${url}`);
  });
  post.mockImplementation(async (url: string) => {
    const id = Number(url.split("/")[3]);
    if (!server.pending.some((item) => item.id === id)) throw new ApiError("Acquisition already completed", 409, null);
    server.pending = server.pending.filter((item) => item.id !== id);
    return { id, acquisition_completed_at: "2026-12-13T10:00:00Z", completed_commitments_count: 4 };
  });
});

describe("Completar adquisición: botó i confirmació", () => {
  it("cada oportunitat de la llista té el botó «Completar adquisición»", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(within(screen.getByRole("table")).getAllByRole("columnheader").at(-1)).toHaveTextContent("Acción");
    expect(completeButton("Piso en Girona")).toBeEnabled();
    expect(completeButton("Expansión BioPack")).toBeEnabled();
  });

  it("demana confirmar l'operació externa abans de completar", async () => {
    const u = user();
    renderPage();
    await u.click(await screen.findByText("Piso en Girona").then(() => completeButton("Piso en Girona")));

    expect(within(dialog()).getByRole("heading", { name: "Completar adquisición" })).toBeInTheDocument();
    expect(dialog()).toHaveTextContent("Confirma que la operación externa de «Piso en Girona» ya se ha completado.");
    expect(confirmButton()).toBeDisabled();

    await u.click(within(dialog()).getByRole("checkbox", { name: "He verificado que la operación externa se ha completado." }));
    expect(confirmButton()).toBeEnabled();
  });

  it("«Cancelar» tanca el diàleg sense completar res", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");
    await u.click(completeButton("Piso en Girona"));

    await u.click(within(dialog()).getByRole("button", { name: "Cancelar" }));

    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByText("Piso en Girona")).toBeInTheDocument();
  });
});

describe("Completar adquisición: compleció correcta", () => {
  it("envia la confirmació, mostra el missatge i treu l'oportunitat de la llista", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");

    await complete(u, "Piso en Girona");

    expect(post).toHaveBeenCalledWith("/moderation/acquisitions/7/complete", { external_operation_confirmed: true }, { skipSessionRedirect: true });
    expect(await screen.findByText(ACQUISITION_COMPLETED)).toBeInTheDocument();
    expect(screen.queryByText("Piso en Girona")).not.toBeInTheDocument();
    // Es pot continuar consultant la llista.
    expect(screen.getByText("Expansión BioPack")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("en completar l'última, mostra el missatge i la llista buida", async () => {
    const u = user();
    server.pending = [GIRONA];
    renderPage();
    await screen.findByText("Piso en Girona");

    await complete(u, "Piso en Girona");

    expect(await screen.findByText(ACQUISITION_COMPLETED)).toBeInTheDocument();
    expect(screen.getByText("No hay adquisiciones pendientes de completar.")).toBeInTheDocument();
  });

  it("el recompte d'«Adquisiciones pendientes» del panell reflecteix el canvi", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");

    await complete(u, "Piso en Girona");
    await screen.findByText(ACQUISITION_COMPLETED);
    await u.click(screen.getByRole("link", { name: "Volver al panel" }));

    const sections = within(await screen.findByRole("list", { name: "Secciones de moderación" }));
    expect(await sections.findByRole("link", { name: /^Adquisiciones pendientes1$/ })).toBeInTheDocument();
  });

  it("si el resum del panell ja estava carregat, també s'actualitza al moment", async () => {
    const u = user();
    await useModerationStore.getState().fetchSummary();
    expect(useModerationStore.getState().summary?.pending_acquisitions_count).toBe(2);
    renderPage();
    await screen.findByText("Piso en Girona");

    await complete(u, "Piso en Girona");
    await screen.findByText(ACQUISITION_COMPLETED);

    const summary = useModerationStore.getState().summary!;
    expect(summary.pending_acquisitions_count).toBe(1);
    expect(summary.activities.map((activity) => activity.opportunity_id)).toEqual([44]);
  });
});

describe("Completar adquisición: duplicats i doble enviament", () => {
  it("mentre es completa, no es pot tornar a enviar ni iniciar-ne cap altra", async () => {
    const u = user();
    let finish!: () => void;
    post.mockReturnValue(new Promise((resolve) => { finish = () => resolve({}); }));
    renderPage();
    await screen.findByText("Piso en Girona");

    await complete(u, "Piso en Girona");

    expect(confirmButton()).toBeDisabled();
    expect(confirmButton()).toHaveTextContent("Completando…");
    expect(completeButton("Expansión BioPack", true)).toBeDisabled();
    expect(await useModerationStore.getState().completeAcquisition(7)).toBe(false);
    expect(post).toHaveBeenCalledOnce();

    finish();
    expect(await screen.findByText(ACQUISITION_COMPLETED)).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(completeButton("Expansión BioPack", true)).toBeEnabled();
  });

  it("si ja s'havia completat, mostra «Esta adquisición ya se ha completado.» i no la manté a la llista", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");
    // Un altre moderador l'ha completada mentrestant.
    server.pending = [BIOPACK];

    await complete(u, "Piso en Girona");

    expect(await screen.findByRole("alert")).toHaveTextContent(ACQUISITION_ALREADY_COMPLETED);
    expect(screen.queryByText("Piso en Girona")).not.toBeInTheDocument();
    expect(post).toHaveBeenCalledOnce();
  });
});

describe("Completar adquisición: errors", () => {
  it.each([
    ["una inconsistència (409)", new ApiError("Inconsistent reserved balance", 409, null)],
    ["un conflicte (409)", new ApiError("Acquisition completion conflict", 409, null)],
    ["un error del servidor", new ApiError("Internal Server Error", 500, null)],
    ["un error de xarxa", new TypeError("Failed to fetch")],
  ])("amb %s mostra l'error i l'adquisició continua pendent", async (_, error) => {
    const u = user();
    post.mockRejectedValueOnce(error);
    renderPage();
    await screen.findByText("Piso en Girona");

    await complete(u, "Piso en Girona");

    expect(await screen.findByRole("alert")).toHaveTextContent(ACQUISITION_FAILED);
    expect(screen.getByText("Piso en Girona")).toBeInTheDocument();
    expect(completeButton("Piso en Girona")).toBeEnabled();
  });

  it("si ja no està pendent, mostra l'error i torna a llegir la llista", async () => {
    const u = user();
    renderPage();
    await screen.findByText("Piso en Girona");
    server.pending = [BIOPACK];
    post.mockRejectedValueOnce(new ApiError("Acquisition not pending", 409, null));

    await complete(u, "Piso en Girona");

    expect(await screen.findByRole("alert")).toHaveTextContent(ACQUISITION_FAILED);
    await vi.waitFor(() => expect(screen.queryByText("Piso en Girona")).not.toBeInTheDocument());
    expect(screen.getByText("Expansión BioPack")).toBeInTheDocument();
  });

  it("si el compte ja no és moderador (403), denega l'accés sense missatge", async () => {
    const u = user();
    post.mockRejectedValueOnce(new ApiError("Moderator required", 403, null));
    renderPage();
    await screen.findByText("Piso en Girona");

    await complete(u, "Piso en Girona");

    expect(await screen.findByRole("heading", { name: "Inicio" })).toBeInTheDocument();
    expect(screen.queryByText(ACQUISITION_FAILED)).not.toBeInTheDocument();
  });
});
