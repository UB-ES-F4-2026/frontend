import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import CompletedInvestmentCard from "../src/pages/investments/CompletedInvestmentCard";
import InvestmentCard from "../src/pages/investments/InvestmentCard";
import MyOpportunityCard from "../src/pages/my-opportunities/MyOpportunityCard";
import OpportunityBackLink from "../src/pages/opportunities/common/OpportunityBackLink";
import OpportunityCard from "../src/pages/opportunities/common/OpportunityCard";
import { useAuthStore } from "../src/store/useAuthStore";
import { useOpportunityStore, type Opportunity } from "../src/store/useOpportunityStore";

// L'enllaç «Volver» del detall torna a la pantalla des d'on s'ha obert. Targetes i enllaç reals;
// les rutes del detall només mostren l'enllaç.
const TITLE = "Piso en Girona";

const base = {
  id: 7,
  title: TITLE,
  type: "real_estate" as const,
  funding_status: "in_funding" as const,
  target_amount_cents: 7_200_000,
  committed_cents: 4_510_000,
  deadline: "2099-12-15T22:59:00Z",
  is_public: true,
};

const catalogOpportunity: Opportunity = {
  ...base,
  user_id: 10,
  description: "Descripción.",
  location: "Girona, Cataluña",
  cover_image_url: null,
  date_published: "2026-11-02T09:00:00Z",
  date_closed: null,
  created_at: "2026-11-01T09:00:00Z",
  updated_at: "2026-11-01T09:00:00Z",
  saved: true,
};

const investmentCard = (
  <InvestmentCard
    investment={{
      id: 1,
      amount_cents: 10_000,
      created_at: "2026-11-11T10:00:00Z",
      estimated_equity: null,
      can_retire: false,
      opportunity: base,
    }}
  />
);

const completedCard = (
  <CompletedInvestmentCard
    investment={{
      opportunity: { ...base, type: "equity" },
      completed_at: "2026-11-01T10:00:00Z",
      estimated_equity: null,
      invested_cents: 10_000,
      received_cents: 0,
      contributions: [{ id: 80, amount_cents: 10_000, created_at: "2026-10-03T17:40:00Z" }],
      distributions: [],
    }}
  />
);

const myOpportunityCard = (
  <MyOpportunityCard
    opportunity={{
      ...base,
      investors_count: 3,
      date_published: "2026-11-02T09:00:00Z",
      created_at: "2026-11-01T09:00:00Z",
      can_publish_announcements: false,
      can_manage: false,
      acquisition_completed_at: null,
      can_distribute: false,
    }}
    onCancel={() => {}}
  />
);

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderAt = (entry: string | { pathname: string; state: unknown }, card?: ReactNode) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/opportunities/:kind/:id" element={<OpportunityBackLink />} />
        <Route path="*" element={card} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const currentPath = () => screen.getByLabelText("Ruta actual").textContent;

beforeEach(() => {
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useAuthStore.setState(useAuthStore.getInitialState(), true);
});

describe("OpportunityBackLink", () => {
  it.each([
    ["el catàleg", "/opportunities", "Volver a oportunidades", <OpportunityCard opportunity={catalogOpportunity} />],
    ["«Oportunidades guardadas»", "/saved-opportunities", "Volver a oportunidades guardadas", <OpportunityCard opportunity={catalogOpportunity} />],
    ["un compromís de «Mis inversiones»", "/my-investments", "Volver a mis inversiones", investmentCard],
    ["una inversió completada", "/my-investments", "Volver a mis inversiones", completedCard],
    ["«Mis oportunidades»", "/my-opportunities", "Volver a mis oportunidades", myOpportunityCard],
  ])("des de %s, torna a la mateixa pantalla", async (_, path, label, card) => {
    const user = userEvent.setup();
    renderAt(path, card);

    await user.click(screen.getByText(TITLE));
    expect(currentPath()).toMatch(/^\/opportunities\/(real-estate|equity)\/7$/);

    await user.click(screen.getByRole("link", { name: label }));
    expect(currentPath()).toBe(path);
  });

  it.each([
    ["sense origen (enllaç directe)", null],
    ["amb un origen desconegut", { from: "https://example.com" }],
    ["amb un estat d'una altra forma", "my-investments"],
  ])("%s, torna al catàleg", (_, state) => {
    renderAt({ pathname: "/opportunities/equity/7", state });

    expect(screen.getByRole("link", { name: "Volver a oportunidades" })).toHaveAttribute("href", "/opportunities");
  });
});
