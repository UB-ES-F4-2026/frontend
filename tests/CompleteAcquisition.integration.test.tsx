import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/app/App";
import SessionManager from "../src/components/SessionManager";
import { useAuthStore } from "../src/store/useAuthStore";
import { useModerationStore, ACQUISITION_COMPLETED, ACQUISITION_FAILED } from "../src/store/useModerationStore";
import { GIRONA, BIOPACK } from "./support/moderation";

// Composició real de l'aplicació; només se simula la frontera fetch.
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const moderator = { id: 3, email: "moderadora@example.com", created_at: "2026-12-13T00:00:00Z", is_moderator: true };
const POST = "/api/moderation/acquisitions/7/complete";
const deferred = () => {
  let finish!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => { finish = resolve; });
  return { pending, resolve: (value: Response) => act(async () => { finish(value); }) };
};
const serve = (post: () => Promise<Response>) => fetchMock.mockImplementation(async (url, init) => {
  if (url === "/api/auth/me") return json(moderator);
  if (url === "/api/moderation/acquisitions") return json([GIRONA, BIOPACK]);
  if (url === "/api/moderation/summary") return json({ pending_review_count: 0, pending_acquisitions_count: 1,
    failed_campaigns_count: 0, activities: [{ opportunity_id: BIOPACK.id, title: BIOPACK.title, opportunity_type: "equity", activity_type: "pending_acquisition" }] });
  if (url === POST && init?.method === "POST") return post();
  throw new Error(`Petició inesperada: ${init?.method} ${url}`);
});
const mount = () => {
  render(<MemoryRouter initialEntries={["/moderation/acquisitions"]}><SessionManager /><App /></MemoryRouter>);
  return userEvent.setup({ delay: null });
};
const open = async (user: ReturnType<typeof userEvent.setup>) => {
  const name = await screen.findByRole("button", { name: GIRONA.title });
  await user.click(within(name.closest("tr")!).getByRole("button", { name: "Completar adquisición" }));
  return within(screen.getByRole("alertdialog"));
};
const confirm = async (user: ReturnType<typeof userEvent.setup>) => {
  const modal = await open(user);
  await user.click(modal.getByRole("checkbox", { name: /He verificado/ }));
  await user.click(modal.getByRole("button", { name: "Confirmar adquisición" }));
};
const postCalls = () => fetchMock.mock.calls.filter(([url, init]) => url === POST && init?.method === "POST");
beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.getState().clearSession();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useModerationStore.getState().resetCompletion();
  useModerationStore.setState(useModerationStore.getInitialState(), true);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("US07.2: compleció amb HTTP real i sessió", () => {
  it("exigeix confirmació, envia una sola petició i actualitza llista i panell", async () => {
    const result = deferred();
    serve(() => result.pending);
    const user = mount();
    const modal = await open(user);
    expect(modal.getByRole("button", { name: "Confirmar adquisición" })).toBeDisabled();
    await user.click(modal.getByRole("checkbox", { name: /He verificado/ }));
    await user.click(modal.getByRole("button", { name: "Confirmar adquisición" }));
    expect(modal.getByRole("button", { name: "Completando…" })).toBeDisabled();
    expect(modal.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    await user.click(modal.getByRole("button", { name: "Completando…" }));
    await user.keyboard("{Escape}");
    expect(postCalls()).toHaveLength(1);
    const [, init] = postCalls()[0];
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual({ external_operation_confirmed: true });
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    await result.resolve(json({ id: 7, acquisition_completed_at: "2026-12-13T10:00:00Z", completed_commitments_count: 2 }));
    expect(await screen.findByText(ACQUISITION_COMPLETED)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: GIRONA.title })).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Volver al panel" }));
    expect(await screen.findByRole("link", { name: /^Adquisiciones pendientes1$/ })).toBeInTheDocument();
  });

  it("cancel·lar la confirmació no envia cap POST", async () => {
    serve(async () => json({}));
    const user = mount();
    const modal = await open(user);
    await user.click(modal.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(postCalls()).toHaveLength(0);
  });

  it("un error conserva l'adquisició i un reintent pot completar-la", async () => {
    let failed = true;
    serve(async () => failed ? json({ detail: "Internal Server Error" }, 500) : json({ id: 7 }));
    const user = mount();
    await confirm(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(ACQUISITION_FAILED);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    failed = false;
    await confirm(user);
    expect(await screen.findByText(ACQUISITION_COMPLETED)).toBeInTheDocument();
    expect(postCalls()).toHaveLength(2);
  });

  it.each([401, 403, 409])("tracta el codi HTTP %s de la compleció", async (status) => {
    serve(async () => json({ detail: status === 409 ? "Acquisition already completed" : "Forbidden" }, status));
    const user = mount();
    await confirm(user);
    if (status === 401) {
      expect(await screen.findByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
      expect(useAuthStore.getState().active_account).toBeNull();
    } else if (status === 403) {
      expect(await screen.findByRole("heading", { name: /Encuentra tu próxima/ })).toBeInTheDocument();
      expect(screen.queryByText(ACQUISITION_FAILED)).not.toBeInTheDocument();
    } else {
      expect(await screen.findByRole("alert")).toHaveTextContent("Esta adquisición ya se ha completado.");
      expect(screen.queryByRole("button", { name: GIRONA.title })).not.toBeInTheDocument();
    }
  });

  it.each([200, 401, 500])("una resposta tardana %s no modifica ni expulsa la sessió nova", async (status) => {
    const response = deferred();
    serve(() => response.pending);
    const user = mount();
    await confirm(user);
    const account = { ...moderator, id: 99, email: "nova@example.com" };
    await act(async () => {
      useAuthStore.getState().clearSession();
      useAuthStore.setState({ active_account: account });
    });
    await response.resolve(json(status === 200 ? { id: 7 } : { detail: "Old response" }, status));
    expect(useAuthStore.getState().active_account?.id).toBe(99);
    expect(useModerationStore.getState().completion).toBeNull();
    expect(screen.queryByText(ACQUISITION_COMPLETED)).not.toBeInTheDocument();
    expect(screen.queryByText(ACQUISITION_FAILED)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Iniciar sesión" })).not.toBeInTheDocument();
  });
});
