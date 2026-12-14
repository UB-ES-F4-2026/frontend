import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import SessionManager from "../src/components/SessionManager";
import { useAuthStore } from "../src/store/useAuthStore";
import {
  MODERATION_DATA_ERROR,
  REVIEW_APPROVED,
  REVIEW_CHANGED,
  REVIEW_DEADLINE_PASSED,
  REVIEW_FAILED,
  REVIEW_NOT_PENDING,
  useModerationStore,
  type PendingReview,
} from "../src/store/useModerationStore";
import { BARRI_VELL, BIOPACK_REVIEW } from "./support/moderation";

// Composició real de l'aplicació; només se simula la frontera fetch. Els cossos són els del
// contracte del backend (docs/backend/OPPORTUNITY_REVIEW.md).
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const moderator = { id: 3, email: "moderadora@example.com", created_at: "2026-12-13T00:00:00Z", is_moderator: true };
const APPROVE = `/api/moderation/opportunities/${BARRI_VELL.id}/approve`;
const deferred = () => {
  let finish!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => { finish = resolve; });
  return { pending, resolve: (value: Response) => act(async () => { finish(value); }) };
};

// Backend simulat: les pendents; el resum del panell en surt.
let pending: PendingReview[];
let listStatus: number;
const serve = (decide: () => Promise<Response>) => fetchMock.mockImplementation(async (url, init) => {
  if (url === "/api/auth/me") return json(moderator);
  if (url === "/api/moderation/opportunities/pending") return listStatus === 200 ? json(pending) : json({ detail: "Error" }, listStatus);
  if (url === "/api/moderation/summary") {
    return json({
      pending_review_count: pending.length, pending_acquisitions_count: 0, failed_campaigns_count: 0,
      activities: pending.map((item) => ({ opportunity_id: item.id, title: item.title, opportunity_type: item.type, activity_type: "pending_review" })),
    });
  }
  if (url === APPROVE && init?.method === "POST") return decide();
  throw new Error(`Petició inesperada: ${init?.method} ${url}`);
});
const mount = () => {
  render(<MemoryRouter initialEntries={["/moderation/reviews"]}><SessionManager /><App /></MemoryRouter>);
  return userEvent.setup({ delay: null });
};
const open = async (user: ReturnType<typeof userEvent.setup>) => {
  const name = await screen.findByRole("button", { name: BARRI_VELL.title });
  await user.click(within(name.closest("tr")!).getByRole("button", { name: "Aprobar" }));
  return within(screen.getByRole("alertdialog"));
};
const confirm = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click((await open(user)).getByRole("button", { name: "Aprobar y publicar" }));
};
const postCalls = () => fetchMock.mock.calls.filter(([url, init]) => url === APPROVE && init?.method === "POST");
const listCalls = () => fetchMock.mock.calls.filter(([url]) => url === "/api/moderation/opportunities/pending");
const decided = () => json({
  id: BARRI_VELL.id, title: BARRI_VELL.title, type: BARRI_VELL.type, status: "published",
  date_published: "2026-12-14T10:00:00Z", reviewed_at: "2026-12-14T10:00:00Z",
});

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.getState().clearSession();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useModerationStore.getState().resetReview();
  useModerationStore.setState(useModerationStore.getInitialState(), true);
  pending = [BARRI_VELL, BIOPACK_REVIEW];
  listStatus = 200;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("US07.1: revisió amb HTTP real i sessió", () => {
  it("envia una sola petició amb la versió i actualitza la llista i el panell", async () => {
    const result = deferred();
    serve(() => result.pending);
    const user = mount();
    await confirm(user);

    const modal = within(screen.getByRole("alertdialog"));
    expect(modal.getByRole("button", { name: "Aprobando…" })).toBeDisabled();
    await user.click(modal.getByRole("button", { name: "Aprobando…" }));
    await user.keyboard("{Escape}");
    expect(postCalls()).toHaveLength(1);
    const [, init] = postCalls()[0];
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual({ version: 1 });
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");

    pending = [BIOPACK_REVIEW];
    await result.resolve(decided());

    expect(await screen.findByText(REVIEW_APPROVED)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: BARRI_VELL.title })).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Volver al panel" }));
    expect(await screen.findByRole("link", { name: /^Pendientes de revisión1$/ })).toBeInTheDocument();
  });

  it("«Cancelar» no envia cap decisió", async () => {
    serve(async () => decided());
    const user = mount();
    await user.click((await open(user)).getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(postCalls()).toHaveLength(0);
  });

  it.each([
    ["not_pending", "Opportunity is not pending review", REVIEW_NOT_PENDING, false, 1],
    ["opportunity_changed", "Opportunity has changed", REVIEW_CHANGED, true, 2],
    ["deadline_passed", "Opportunity deadline has passed", REVIEW_DEADLINE_PASSED, true, 1],
  ])("el 409 %s es mostra i deixa la llista com toca", async (code, detail, message, stays, lists) => {
    serve(async () => json({ detail, code }, 409));
    const user = mount();
    await confirm(user);

    expect(await screen.findByText(message)).toBeInTheDocument();
    if (stays) expect(await screen.findByRole("button", { name: BARRI_VELL.title })).toBeInTheDocument();
    else expect(screen.queryByRole("button", { name: BARRI_VELL.title })).not.toBeInTheDocument();
    expect(listCalls()).toHaveLength(lists);
  });

  it.each([500, 422])("un %s no desa res i es pot tornar a decidir", async (status) => {
    let failed = true;
    serve(async () => failed ? json({ detail: "Error" }, status) : decided());
    const user = mount();
    await confirm(user);

    expect(await screen.findByText(REVIEW_FAILED)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: BARRI_VELL.title })).toBeInTheDocument();
    failed = false;
    await confirm(user);
    expect(await screen.findByText(REVIEW_APPROVED)).toBeInTheDocument();
    expect(postCalls()).toHaveLength(2);
  });

  it("si la llista no es pot carregar, «Reintentar» la torna a demanar", async () => {
    listStatus = 500;
    serve(async () => decided());
    const user = mount();

    expect(await screen.findByText(MODERATION_DATA_ERROR)).toBeInTheDocument();
    listStatus = 200;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("button", { name: BARRI_VELL.title })).toBeInTheDocument();
  });

  it("amb la sessió caducada porta a l'inici de sessió", async () => {
    serve(async () => json({ detail: "Invalid or missing session" }, 401));
    const user = mount();
    await confirm(user);

    expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
    expect(useAuthStore.getState().active_account).toBeNull();
  });

  it("si ja no és moderador (403), torna a l'inici sense cap missatge de permisos", async () => {
    serve(async () => json({ detail: "Moderator required" }, 403));
    const user = mount();
    await confirm(user);

    expect(await screen.findByRole("heading", { name: /Encuentra tu próxima/ })).toBeInTheDocument();
    expect(screen.queryByText(REVIEW_FAILED)).not.toBeInTheDocument();
    expect(screen.queryByText(/permisos/)).not.toBeInTheDocument();
  });
});
