import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FeatureFlagManager from "../src/components/FeatureFlagManager";
import HomePage from "../src/pages/home/HomePage";
import { useAuthStore } from "../src/store/useAuthStore";
import { useFeatureFlagStore } from "../src/store/useFeatureFlagStore";

// Gestor, store, pàgina i src/service/api.ts reals: només se simula fetch.
const fetchMock = vi.fn<typeof fetch>();
const account = { id: 7, email: "dev@example.com", created_at: "2026-12-01T10:00:00Z" };
const BANNER = /funcionalidad activada por feature flag/;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json" },
});

const flagRequests = () => fetchMock.mock.calls.filter(([url]) => url === "/api/feature-flags");

function renderHome() {
  render(
    <MemoryRouter>
      <FeatureFlagManager />
      <HomePage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useFeatureFlagStore.setState(useFeatureFlagStore.getInitialState(), true);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("Feature flags: integració de gestor, store, pàgina i API", () => {
  it("no demana els flags fins que la sessió està resolta", async () => {
    fetchMock.mockResolvedValue(json({ demo_banner: true }));
    renderHome();

    expect(fetchMock).not.toHaveBeenCalled();

    act(() => useAuthStore.setState({ sessionChecked: true }));

    expect(await screen.findByText(BANNER)).toBeInTheDocument();
    expect(flagRequests()).toHaveLength(1);
    const [, init] = flagRequests()[0];
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
  });

  it("amb el flag apagat el bàner no apareix", async () => {
    useAuthStore.setState({ sessionChecked: true });
    fetchMock.mockResolvedValue(json({ demo_banner: false }));
    renderHome();

    await waitFor(() => expect(useFeatureFlagStore.getState().status).toBe("success"));
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
  });

  it("torna a demanar els flags en iniciar i tancar sessió", async () => {
    useAuthStore.setState({ sessionChecked: true });
    fetchMock
      .mockResolvedValueOnce(json({ demo_banner: false }))
      .mockResolvedValueOnce(json({ demo_banner: true }))
      .mockResolvedValueOnce(json({ demo_banner: false }));
    renderHome();
    await waitFor(() => expect(flagRequests()).toHaveLength(1));
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();

    act(() => useAuthStore.setState({ active_account: account }));

    expect(await screen.findByText(BANNER)).toBeInTheDocument();
    expect(flagRequests()).toHaveLength(2);

    act(() => useAuthStore.getState().clearSession());

    await waitFor(() => expect(screen.queryByText(BANNER)).not.toBeInTheDocument());
    expect(flagRequests()).toHaveLength(3);
  });

  it("si el backend falla, la pàgina funciona sense les funcionalitats en proves", async () => {
    useAuthStore.setState({ sessionChecked: true });
    fetchMock.mockResolvedValue(json({ detail: "Internal Server Error" }, 500));
    renderHome();

    await waitFor(() => expect(useFeatureFlagStore.getState().status).toBe("error"));
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver oportunidades" })).toBeInTheDocument();
  });
});
