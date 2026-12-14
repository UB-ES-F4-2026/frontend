import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RequireAuth from "../src/components/RequireAuth";
import ModerationPanelPage from "../src/pages/moderation/ModerationPanelPage";
import PendingReviewsPage from "../src/pages/moderation/PendingReviewsPage";
import { ApiError, fintechGet, fintechPost } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import {
  MODERATION_DATA_ERROR,
  REVIEW_APPROVED,
  REVIEW_CHANGED,
  REVIEW_DEADLINE_PASSED,
  REVIEW_FAILED,
  REVIEW_NOT_PENDING,
  REVIEW_REJECTED,
  useModerationStore,
  type PendingReview,
} from "../src/store/useModerationStore";
import { BARRI_VELL, BIOPACK_REVIEW, reviewDetail } from "./support/moderation";

// Pàgines, diàlegs, guarda de rutes i store reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const post = vi.mocked(fintechPost);

const moderator = { id: 3, email: "moderador@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: true };
const investor = { id: 1, email: "user@example.com", created_at: "2026-10-27T10:00:00Z", is_moderator: false };

// Backend simulat: les pendents amb la seva versió actual; el resum del panell en surt.
let server: { pending: PendingReview[]; listError: Error | null };
// Resposta del POST de la decisió. Per defecte la desa: l'oportunitat deixa d'estar pendent.
let decide: (id: number, decision: string, body: unknown) => Promise<unknown>;
const resolve = (id: number) => { server.pending = server.pending.filter((item) => item.id !== id); };
const conflict = (code: string) => new ApiError("Conflict", 409, { detail: "Conflict", code });

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/moderation/reviews"]}>
      <Routes>
        <Route path="/moderation/reviews" element={<RequireAuth moderator quiet><PendingReviewsPage /></RequireAuth>} />
        <Route path="/moderation" element={<RequireAuth moderator><ModerationPanelPage /></RequireAuth>} />
        <Route path="/login" element={<h1>Iniciar sesión</h1>} />
        <Route path="/" element={<h1>Inicio</h1>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const user = () => userEvent.setup({ delay: null });
type User = ReturnType<typeof user>;
const path = () => screen.getByLabelText("Ruta actual");
const table = () => screen.getByRole("table", { name: "Pendientes de revisión" });
const bodyRows = () => within(table()).getAllByRole("row").slice(1);
const cells = (row: HTMLElement) => within(row).getAllByRole("cell").map((cell) => cell.textContent);
// Amb un diàleg obert, la pàgina de sota queda fora de l'arbre d'accessibilitat: `hidden` la consulta igualment.
const rowOf = (title: string) => screen.getByRole("button", { name: title, hidden: true }).closest("tr") as HTMLElement;
const rowButton = (title: string, name: string) => within(rowOf(title)).getByRole("button", { name, hidden: true });
const confirmation = () => within(screen.getByRole("alertdialog"));
const pendingRequests = () => get.mock.calls.filter(([url]) => url === "/moderation/opportunities/pending");
// Avís del resultat: «status» si s'ha desat i «alert» si no. Es busca pel text perquè la ruta actual
// també és un <output>, amb rol «status».
const notice = async (message: string, role: "status" | "alert") => {
  const text = await screen.findByText(message);
  expect(text.closest(`[role="${role}"]`)).not.toBeNull();
};

// Obre la confirmació de la fila.
const open = async (u: User, title: string, action: "Aprobar" | "Rechazar") => {
  await screen.findByRole("button", { name: title });
  await u.click(rowButton(title, action));
  return confirmation();
};
const approve = async (u: User, title: string) => {
  await u.click((await open(u, title, "Aprobar")).getByRole("button", { name: "Aprobar y publicar" }));
};
const reject = async (u: User, title: string) => {
  await u.click((await open(u, title, "Rechazar")).getByRole("button", { name: "Rechazar oportunidad" }));
};

beforeEach(() => {
  vi.resetAllMocks();
  // Invalida qualsevol decisió que hagi quedat a mig camí en una prova anterior.
  useModerationStore.getState().resetReview();
  useModerationStore.setState(useModerationStore.getInitialState(), true);
  useAuthStore.setState({ ...useAuthStore.getInitialState(), active_account: moderator, sessionChecked: true });
  server = { pending: [BARRI_VELL, BIOPACK_REVIEW], listError: null };
  decide = async (id) => { resolve(id); return {}; };
  get.mockImplementation(async (url: string) => {
    if (url === "/moderation/opportunities/pending") {
      if (server.listError) throw server.listError;
      return server.pending.map((item) => ({ ...item }));
    }
    if (url === "/moderation/summary") {
      return {
        pending_review_count: server.pending.length,
        pending_acquisitions_count: 0,
        failed_campaigns_count: 0,
        activities: server.pending.map((item) => ({
          opportunity_id: item.id, title: item.title, opportunity_type: item.type, activity_type: "pending_review",
        })),
      };
    }
    const match = /^\/moderation\/opportunities\/(\d+)$/.exec(url);
    const item = match && server.pending.find((candidate) => candidate.id === Number(match[1]));
    if (item) return reviewDetail(item);
    throw new Error(`Petició inesperada: ${url}`);
  });
  post.mockImplementation(async (url: string, body?: unknown) => {
    const match = /^\/moderation\/opportunities\/(\d+)\/(approve|reject)$/.exec(url);
    if (!match) throw new Error(`Petició inesperada: ${url}`);
    return decide(Number(match[1]), match[2], body);
  });
});

describe("Pendientes de revisión: pantalla i llista (criteris 1 i 2)", () => {
  it("mostra el títol, el subtítol i «Volver al panel»", async () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Pendientes de revisión" })).toBeInTheDocument();
    expect(screen.getByText("Revisa las oportunidades propuestas por las entidades promotoras antes de su publicación.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver al panel" })).toBeInTheDocument();
    await screen.findByRole("button", { name: BARRI_VELL.title });
  });

  it("mostra una fila per pendent, amb el nom, el tipus, l'entitat i «Aprobar» i «Rechazar»", async () => {
    renderPage();
    await screen.findByRole("button", { name: BARRI_VELL.title });

    expect(get).toHaveBeenCalledWith("/moderation/opportunities/pending", expect.anything());
    expect(within(table()).getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Oportunidad", "Tipo de activo", "Entidad promotora", "Acciones",
    ]);
    expect(bodyRows().map(cells)).toEqual([
      ["Residencial del Barri Vell", "Inmobiliaria", "Inversiones Mediterrània, S.L.", "AprobarRechazar"],
      ["Expansión de BioPack", "Empresarial", "BioPack Iberia, S.L.", "AprobarRechazar"],
    ]);
    // Els botons de cada fila diuen a quina oportunitat s'apliquen.
    expect(rowButton(BIOPACK_REVIEW.title, "Rechazar")).toHaveAccessibleDescription(BIOPACK_REVIEW.title);
  });

  it("sense pendents mostra «No hay oportunidades pendientes de revisión.» sense taula", async () => {
    server.pending = [];
    renderPage();

    expect(await screen.findByText("No hay oportunidades pendientes de revisión.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("mentre carrega ho indica, sense taula ni estat buit", () => {
    get.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByText("Cargando las oportunidades pendientes…")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText("No hay oportunidades pendientes de revisión.")).not.toBeInTheDocument();
  });
});

describe("Pendientes de revisión: fitxa (criteri 3)", () => {
  it("el nom obre la fitxa en una finestra sense accions i en tancar-la es torna a la llista", async () => {
    const u = user();
    renderPage();
    await u.click(await screen.findByRole("button", { name: BARRI_VELL.title }));

    expect(get).toHaveBeenCalledWith("/moderation/opportunities/12", expect.anything());
    const modal = within(screen.getByRole("dialog", { name: "Detalle de la oportunidad" }));
    expect(await modal.findByRole("heading", { level: 1, name: BARRI_VELL.title })).toBeInTheDocument();
    expect(modal.queryByRole("button", { name: /Quiero invertir|Aprobar|Rechazar/ })).not.toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/moderation\/reviews$/);

    await u.click(screen.getByRole("button", { name: "Cerrar detalle" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bodyRows()).toHaveLength(2);
  });

  it("la decisió s'aplica a la versió que s'ha consultat a la fitxa", async () => {
    const u = user();
    renderPage();
    await screen.findByRole("button", { name: BARRI_VELL.title });
    // El promotor l'edita després de carregar la llista; el moderador en consulta la fitxa nova.
    server.pending = [{ ...BARRI_VELL, version: 2 }, BIOPACK_REVIEW];
    await u.click(screen.getByRole("button", { name: BARRI_VELL.title }));
    await screen.findByRole("heading", { level: 1, name: BARRI_VELL.title });
    await u.click(screen.getByRole("button", { name: "Cerrar detalle" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await approve(u, BARRI_VELL.title);

    expect(post).toHaveBeenCalledWith("/moderation/opportunities/12/approve", { version: 2 }, { skipSessionRedirect: true });
    expect(await screen.findByText(REVIEW_APPROVED)).toBeInTheDocument();
  });
});

describe("Pendientes de revisión: confirmacions (criteri 4)", () => {
  it("«Aprobar» demana confirmació amb el nom, el tipus i l'entitat", async () => {
    const u = user();
    renderPage();
    const modal = await open(u, BARRI_VELL.title, "Aprobar");

    expect(modal.getByRole("heading", { name: "Aprobar oportunidad" })).toBeInTheDocument();
    expect(modal.getByText('¿Quieres aprobar "Residencial del Barri Vell" y publicarla en el catálogo?')).toBeInTheDocument();
    expect(modal.getAllByRole("term").map((term) => term.textContent)).toEqual(["Tipo de activo", "Entidad promotora"]);
    expect(modal.getAllByRole("definition").map((value) => value.textContent)).toEqual(["Inmobiliaria", "Inversiones Mediterrània, S.L."]);
    expect(modal.getByRole("button", { name: "Cancelar" })).toBeEnabled();
    expect(modal.getByRole("button", { name: "Aprobar y publicar" })).toBeEnabled();
  });

  it("«Rechazar» demana confirmació i avisa que no es publicarà", async () => {
    const u = user();
    renderPage();
    const modal = await open(u, BIOPACK_REVIEW.title, "Rechazar");

    expect(modal.getByRole("heading", { name: "Rechazar oportunidad" })).toBeInTheDocument();
    expect(modal.getByText('¿Quieres rechazar "Expansión de BioPack"? La oportunidad no se publicará en el catálogo.')).toBeInTheDocument();
    expect(modal.getAllByRole("definition").map((value) => value.textContent)).toEqual(["Empresarial", "BioPack Iberia, S.L."]);
    expect(modal.getByRole("button", { name: "Rechazar oportunidad" })).toBeEnabled();
  });

  it.each(["Aprobar", "Rechazar"] as const)("«Cancelar» tanca la confirmació de «%s» sense desar res", async (action) => {
    const u = user();
    renderPage();
    const modal = await open(u, BARRI_VELL.title, action);

    await u.click(modal.getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(post).not.toHaveBeenCalled();
    expect(bodyRows()).toHaveLength(2);
    expect(screen.queryByText(/correctamente/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Pendientes de revisión: aprovar i rebutjar (criteris 5 i 6)", () => {
  it("en aprovar, envia la versió de la llista, ho confirma i la treu de la llista", async () => {
    const u = user();
    renderPage();
    await approve(u, BARRI_VELL.title);

    expect(post).toHaveBeenCalledWith("/moderation/opportunities/12/approve", { version: 1 }, { skipSessionRedirect: true });
    await notice(REVIEW_APPROVED, "status");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: BARRI_VELL.title })).not.toBeInTheDocument();
    expect(bodyRows().map((row) => cells(row)[0])).toEqual([BIOPACK_REVIEW.title]);
  });

  it("en rebutjar l'última, ho confirma i mostra la llista buida", async () => {
    const u = user();
    server.pending = [BIOPACK_REVIEW];
    renderPage();
    await reject(u, BIOPACK_REVIEW.title);

    expect(post).toHaveBeenCalledWith("/moderation/opportunities/13/reject", { version: 1 }, { skipSessionRedirect: true });
    await notice(REVIEW_REJECTED, "status");
    expect(screen.getByText("No hay oportunidades pendientes de revisión.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("mentre s'envia, no es pot tornar a confirmar, tancar ni decidir cap altra", async () => {
    const u = user();
    let release!: () => void;
    decide = (id) => new Promise((done) => { release = () => { resolve(id); done({}); }; });
    renderPage();
    await approve(u, BARRI_VELL.title);

    const modal = confirmation();
    expect(modal.getByRole("button", { name: "Aprobando…" })).toBeDisabled();
    expect(modal.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(rowButton(BIOPACK_REVIEW.title, "Aprobar")).toBeDisabled();
    expect(rowButton(BIOPACK_REVIEW.title, "Rechazar")).toBeDisabled();
    await u.click(modal.getByRole("button", { name: "Aprobando…" }));
    await u.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);

    await act(async () => release());

    await notice(REVIEW_APPROVED, "status");
    expect(rowButton(BIOPACK_REVIEW.title, "Aprobar")).toBeEnabled();
  });
});

describe("Pendientes de revisión: conflictes i errors (criteris 8 a 11)", () => {
  it("si ja no està pendent, ho indica i la treu de la llista", async () => {
    const u = user();
    decide = async (id) => { resolve(id); throw conflict("not_pending"); };
    renderPage();
    await reject(u, BARRI_VELL.title);

    await notice(REVIEW_NOT_PENDING, "alert");
    expect(screen.queryByRole("button", { name: BARRI_VELL.title })).not.toBeInTheDocument();
    expect(bodyRows()).toHaveLength(1);
  });

  it("si ha canviat, ho indica, la conserva i torna a llegir la llista per decidir sobre la versió nova", async () => {
    const u = user();
    renderPage();
    await screen.findByRole("button", { name: BARRI_VELL.title });
    // El promotor l'edita mentre el moderador té la llista oberta.
    server.pending = [{ ...BARRI_VELL, version: 2 }, BIOPACK_REVIEW];
    decide = async (id, _decision, body) => {
      if ((body as { version: number }).version !== 2) throw conflict("opportunity_changed");
      resolve(id);
      return {};
    };
    await approve(u, BARRI_VELL.title);

    await notice(REVIEW_CHANGED, "alert");
    await screen.findByRole("button", { name: BARRI_VELL.title });
    expect(pendingRequests()).toHaveLength(2);
    expect(bodyRows()).toHaveLength(2);

    await approve(u, BARRI_VELL.title);

    expect(post).toHaveBeenLastCalledWith("/moderation/opportunities/12/approve", { version: 2 }, { skipSessionRedirect: true });
    await notice(REVIEW_APPROVED, "status");
  });

  it("amb el termini vençut no l'aprova: continua pendent i es pot rebutjar", async () => {
    const u = user();
    decide = async (id, decision) => {
      if (decision === "approve") throw conflict("deadline_passed");
      resolve(id);
      return {};
    };
    renderPage();
    await approve(u, BARRI_VELL.title);

    await notice(REVIEW_DEADLINE_PASSED, "alert");
    expect(bodyRows()).toHaveLength(2);

    await reject(u, BARRI_VELL.title);

    await notice(REVIEW_REJECTED, "status");
    expect(screen.queryByRole("button", { name: BARRI_VELL.title })).not.toBeInTheDocument();
  });

  it.each([
    ["un error del servidor", new ApiError("Internal Server Error", 500, null)],
    ["una petició rebutjada", new ApiError("Unprocessable Entity", 422, null)],
    ["un 409 sense codi conegut", new ApiError("Conflict", 409, { detail: "Conflict" })],
    ["una fallada de xarxa", new TypeError("Failed to fetch")],
  ])("amb %s, indica que no s'ha desat i la conserva", async (_case, error) => {
    const u = user();
    decide = async () => { throw error; };
    renderPage();
    await approve(u, BARRI_VELL.title);

    await notice(REVIEW_FAILED, "alert");
    expect(bodyRows()).toHaveLength(2);
    expect(rowButton(BARRI_VELL.title, "Aprobar")).toBeEnabled();
  });

  it("si la llista no es pot carregar, ho indica amb «Reintentar»", async () => {
    const u = user();
    server.listError = new ApiError("Internal Server Error", 500, null);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(MODERATION_DATA_ERROR);
    server.listError = null;
    await u.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("button", { name: BARRI_VELL.title })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Pendientes de revisión: tornar al panell (criteri 7)", () => {
  const sectionBox = () => screen.getByRole("link", { name: /^Pendientes de revisión/ });
  const activities = () => within(screen.getByRole("region", { name: "Actividades pendientes" }));

  it("el panell torna a comptar les pendents i ja no mostra la tasca resolta", async () => {
    const u = user();
    renderPage();
    await approve(u, BARRI_VELL.title);
    await screen.findByText(REVIEW_APPROVED);

    await u.click(screen.getByRole("link", { name: "Volver al panel" }));

    expect(await activities().findByText(BIOPACK_REVIEW.title)).toBeInTheDocument();
    expect(sectionBox()).toHaveTextContent(/^Pendientes de revisión1$/);
    expect(activities().queryByText(BARRI_VELL.title)).not.toBeInTheDocument();
    expect(useModerationStore.getState().hasPending).toBe(true);
  });

  it("sense cap activitat pendent, l'indicador de «Mi espacio» s'apaga", async () => {
    const u = user();
    useModerationStore.setState({ hasPending: true });
    server.pending = [BARRI_VELL];
    renderPage();
    await reject(u, BARRI_VELL.title);
    await screen.findByText(REVIEW_REJECTED);

    await u.click(screen.getByRole("link", { name: "Volver al panel" }));

    expect(await screen.findByText("No hay tareas pendientes de moderación.")).toBeInTheDocument();
    expect(sectionBox()).toHaveTextContent(/^Pendientes de revisión0$/);
    expect(useModerationStore.getState().hasPending).toBe(false);
  });
});

describe("Pendientes de revisión: accés restringit (criteri 12)", () => {
  it("un compte que no és moderador torna a l'inici sense cap missatge ni dades", () => {
    useAuthStore.setState({ active_account: investor });
    renderPage();

    expect(screen.getByRole("heading", { name: "Inicio" })).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/$/);
    expect(screen.queryByText(/permisos/)).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it("sense sessió, porta a l'inici de sessió sense dades", () => {
    useAuthStore.setState({ active_account: null });
    renderPage();

    expect(screen.getByRole("heading", { name: "Iniciar sesión" })).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/login$/);
    expect(get).not.toHaveBeenCalled();
  });

  it("si el backend no reconeix el compte com a moderador (403), torna a l'inici sense missatge", async () => {
    server.listError = new ApiError("Moderator required", 403, null);
    renderPage();

    expect(await screen.findByRole("heading", { name: "Inicio" })).toBeInTheDocument();
    expect(screen.queryByText(/permisos/)).not.toBeInTheDocument();
  });

  it("si deixa de ser moderador abans de decidir (403), torna a l'inici sense missatge", async () => {
    const u = user();
    decide = async () => { throw new ApiError("Moderator required", 403, null); };
    renderPage();
    await approve(u, BARRI_VELL.title);

    expect(await screen.findByRole("heading", { name: "Inicio" })).toBeInTheDocument();
    expect(screen.queryByText(REVIEW_FAILED)).not.toBeInTheDocument();
    expect(screen.queryByText(/permisos/)).not.toBeInTheDocument();
  });
});
