import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyOpportunityCard from "../src/pages/my-opportunities/MyOpportunityCard";
import { fintechGet } from "../src/service/api";
import { DISTRIBUTION_HISTORY_ERROR, useDistributionHistoryStore } from "../src/store/useDistributionHistoryStore";
import type { PromoterOpportunity } from "../src/store/useOpportunityStore";

// Secció «Repartos» de la targeta (US08.2): targeta i store reals; només simulem l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const COMPLETED: PromoterOpportunity = {
  id: 34, title: "Residencial Poblenou – 8 viviendas", type: "real_estate", funding_status: "funded",
  target_amount_cents: 120_000_000, committed_cents: 120_000_000, investors_count: 37,
  deadline: "2026-09-30T21:59:00Z", date_published: "2026-09-02T09:00:00Z", created_at: "2026-08-20T09:00:00Z",
  is_public: true, can_publish_announcements: true, can_manage: false,
  acquisition_completed_at: "2026-10-15T10:00:00Z", can_distribute: true,
};
const distribution = (id: number, amount_cents: number, created_at: string) => ({ id, opportunity_id: 34, amount_cents, created_at });

const renderCard = (opportunity = COMPLETED) =>
  render(<MemoryRouter><MyOpportunityCard opportunity={opportunity} onCancel={vi.fn()} /></MemoryRouter>);
const section = () => screen.getByRole("region", { name: "Repartos" });
const rows = () => within(section()).getAllByRole("row").map((row) =>
  within(row).queryAllByRole("cell").map((cell) => cell.textContent?.replace(/\s/g, " ")));

beforeEach(() => {
  vi.resetAllMocks();
  useDistributionHistoryStore.setState(useDistributionHistoryStore.getInitialState(), true);
});

describe("Historial de repartiments", () => {
  it("mostra el total i cada repartiment amb data, hora de la plataforma i import, del més recent al més antic", async () => {
    get.mockResolvedValue([
      // Les 23:30 UTC del 30 de novembre ja són 1 de desembre a Madrid.
      distribution(13, 930_000, "2026-11-30T23:30:00Z"),
      distribution(12, 930_050, "2026-11-03T09:05:00Z"),
    ]);
    renderCard();

    expect(await within(section()).findByRole("table", { name: "Repartos" })).toBeInTheDocument();
    expect(rows()).toEqual([
      [],
      ["1 dic 2026, 00:30", "9.300,00 €"],
      ["3 nov 2026, 10:05", "9.300,50 €"],
    ]);
    expect(section()).toHaveTextContent("Total repartido 18.600,50 €");
    expect(section()).toHaveAttribute("aria-busy", "false");
  });

  it("dos repartiments iguals del mateix dia es distingeixen per l'hora", async () => {
    get.mockResolvedValue([
      distribution(13, 10_000, "2026-12-01T16:45:00Z"),
      distribution(12, 10_000, "2026-12-01T08:15:00Z"),
    ]);
    renderCard();

    await within(section()).findByRole("table");
    expect(rows().slice(1)).toEqual([["1 dic 2026, 17:45", "100,00 €"], ["1 dic 2026, 09:15", "100,00 €"]]);
  });

  // El repartiment n es va fer el dia n de novembre i és de n €: del més recent al més antic.
  const daily = (count: number) => Array.from({ length: count }, (_, index) => {
    const day = count - index;
    return distribution(day, day * 100, `2026-11-${String(day).padStart(2, "0")}T09:00:00Z`);
  });

  it("amb cinc repartiments els mostra tots, sense «Ver todo»", async () => {
    get.mockResolvedValue(daily(5));
    renderCard();

    await within(section()).findByRole("table");
    expect(rows().slice(1)).toHaveLength(5);
    expect(screen.queryByRole("button", { name: "Ver todo" })).not.toBeInTheDocument();
  });

  it("amb més de cinc, mostra els més recents; «Ver todo» els desplega i «Ver menos» els torna a plegar", async () => {
    get.mockResolvedValue(daily(7));
    const user = userEvent.setup();
    renderCard();

    const toggle = await screen.findByRole("button", { name: "Ver todo" });
    const amounts = () => rows().slice(1).map(([, amount]) => amount);
    const recent = ["7,00 €", "6,00 €", "5,00 €", "4,00 €", "3,00 €"];
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(amounts()).toEqual(recent);
    // El total inclou els que encara no es veuen.
    expect(section()).toHaveTextContent("Total repartido 28,00 €");

    await user.click(toggle);
    expect(amounts()).toEqual([...recent, "2,00 €", "1,00 €"]);
    const collapse = screen.getByRole("button", { name: "Ver menos" });
    expect(collapse).toHaveAttribute("aria-expanded", "true");
    expect(collapse).toHaveFocus();
    expect(section()).toHaveTextContent("Total repartido 28,00 €");

    await user.click(collapse);
    expect(amounts()).toEqual(recent);
    expect(get).toHaveBeenCalledOnce();
  });

  it("sense repartiments, ho diu i no mostra cap total", async () => {
    get.mockResolvedValue([]);
    renderCard();

    expect(await screen.findByText("Aún no has hecho ningún reparto.")).toBeInTheDocument();
    expect(screen.queryByText(/Total repartido/)).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("sense l'adquisició completada, no en mostra res ni consulta l'historial", () => {
    renderCard({ ...COMPLETED, acquisition_completed_at: null, can_distribute: false });

    expect(screen.queryByText(/repart/i)).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it("mentre carrega, ho anuncia i no mostra ni total ni estat buit", async () => {
    let finish!: (data: unknown) => void;
    get.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    renderCard();

    expect(section()).toHaveAttribute("aria-busy", "true");
    expect(within(section()).getByText("Cargando repartos…")).toBeInTheDocument();
    expect(screen.queryByText(/Total repartido|Aún no has hecho/)).not.toBeInTheDocument();

    await act(async () => finish([]));
    expect(screen.queryByText("Cargando repartos…")).not.toBeInTheDocument();
  });

  it("si falla, «Reintentar» torna a carregar-lo sense perdre el focus", async () => {
    get.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce([distribution(12, 10_000, "2026-12-01T08:15:00Z")]);
    const user = userEvent.setup();
    renderCard();

    expect(await screen.findByRole("alert")).toHaveTextContent(DISTRIBUTION_HISTORY_ERROR);
    expect(screen.queryByText(/Total repartido|Aún no has hecho/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await within(section()).findByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(within(section()).getByRole("heading", { name: "Repartos" })).toHaveFocus();
  });

  it("en desaparèixer la targeta, les dades s'esborren", async () => {
    get.mockResolvedValue([distribution(12, 10_000, "2026-12-01T08:15:00Z")]);
    const { unmount } = renderCard();
    await within(section()).findByRole("table");

    unmount();

    expect(useDistributionHistoryStore.getState().histories).toEqual({});
  });
});
