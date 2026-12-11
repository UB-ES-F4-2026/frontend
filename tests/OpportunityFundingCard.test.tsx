import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import OpportunityFundingCard from "../src/pages/opportunities/common/OpportunityFundingCard";

const now = Date.parse("2026-11-22T12:00:00Z");
const base = {
  status: "published",
  committed_cents: 10000,
  target_amount_cents: 100000,
  minimum_contribution_cents: 1000,
  deadline: "2026-12-22T12:00:00Z",
};

describe("US02.4 c7 · Inversió d'una oportunitat tancada", () => {
  it.each([
    { committed_cents: 10000, deadline: "2026-12-22T12:00:00Z" },
    { committed_cents: 100000, deadline: "2026-12-22T12:00:00Z" },
    { committed_cents: 10000, deadline: "2026-10-22T12:00:00Z" },
  ])("el tancament preval amb %o i impedeix obrir la inversió", async (overrides) => {
    const onInvest = vi.fn();
    render(<OpportunityFundingCard opportunity={{ ...base, ...overrides, status: "closed" }} now={now} onInvest={onInvest} />);
    expect(screen.getByText("Oportunidad cerrada")).toBeInTheDocument();
    expect(screen.queryByText("En financiación")).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Quiero invertir" });
    expect(button).toBeDisabled();
    await userEvent.setup().click(button);
    expect(onInvest).not.toHaveBeenCalled();
  });

  it("una oportunitat publicada dins de termini continua admetent inversió", async () => {
    const onInvest = vi.fn();
    render(<OpportunityFundingCard opportunity={base} now={now} onInvest={onInvest} />);
    expect(screen.getByText("En financiación")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Quiero invertir" }));
    expect(onInvest).toHaveBeenCalledOnce();
  });

  it.each([
    [{ committed_cents: 100000, deadline: "2026-10-22T12:00:00Z" }, "Financiación completada"],
    [{ deadline: "2026-10-22T12:00:00Z" }, "Plazo finalizado"],
    [{ date_closed: "2026-11-21T12:00:00Z" }, "Oportunidad cerrada"],
  ])("respecta la prioritat del backend amb %o", async (overrides, label) => {
    const onInvest = vi.fn();
    render(<OpportunityFundingCard opportunity={{ ...base, ...overrides }} now={now} onInvest={onInvest} />);
    expect(screen.getByText(label)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Quiero invertir" });
    expect(button).toBeDisabled();
    await userEvent.setup().click(button);
    expect(onInvest).not.toHaveBeenCalled();
  });
});
