import { describe, expect, it } from "vitest";
import { validateFunding, type FundingValues } from "../src/pages/my-opportunities/create/opportunityDraft";
import { EQUITY_TYPE, REAL_ESTATE_TYPE } from "../src/pages/my-opportunities/create/opportunityTypes";
import type { OpportunityDrafts } from "../src/pages/my-opportunities/create/OpportunityForm";
import type { RealEstateDraft } from "../src/pages/my-opportunities/create/real-estate/realEstateDraft";
import { buildChanges, toDrafts } from "../src/pages/my-opportunities/edit/opportunityChanges";
import type { EditableOpportunity } from "../src/store/useOpportunityEditStore";

// Edició (US06.2): de les dades desades al formulari, i del formulari al PATCH.

const NOW = Date.parse("2026-11-26T12:00:00Z");

// L'oportunitat del mockup, tal com la retorna GET /api/me/opportunities/{id}.
const REAL_ESTATE: EditableOpportunity = {
  id: 31,
  type: "real_estate",
  funding_status: "pending_review",
  title: "Construcción de bloque de pisos en Vilassar de Mar",
  description: "Construcción de un bloque de viviendas en Vilassar de Mar.",
  location: { municipality: "Vilassar de Mar", province: "Barcelona", country: "España" },
  target_amount_cents: 100_000_000,
  committed_cents: 10_000_000,
  minimum_contribution_cents: 50_000,
  deadline: "2027-01-31T22:59:00Z",
  initial_contribution_cents: 10_000_000,
  real_estate: {
    purpose: "construction",
    intended_use: "sale",
    asset_type: "residential",
    surface_m2: "1250.50",
    planned_housing_units: 12,
    estimated_works_end: "2028-06-30",
    estimated_rental_start: null,
    public_latitude: "41.506200",
    public_longitude: "2.392600",
  },
  business: null,
  images: [
    { id: 5, url: "/api/opportunities/31/images/5", position: 0 },
    { id: 6, url: "/api/opportunities/31/images/6", position: 1 },
  ],
  date_published: null,
  can_manage: true,
};

const BUSINESS: EditableOpportunity = {
  ...REAL_ESTATE,
  id: 40,
  type: "equity",
  title: "Cervecera artesana en Girona",
  initial_contribution_cents: null,
  committed_cents: 0,
  real_estate: null,
  business: { sector: "food_and_beverage", phase: "growth", pre_investment_valuation_cents: 135_000_000 },
};

// Condicions validades del formulari, com les passa «Financiación».
const fundingOf = (drafts: OpportunityDrafts<unknown>): FundingValues => {
  const result = validateFunding(drafts.funding, Number.MAX_SAFE_INTEGER, NOW);
  if (!("values" in result)) throw new Error(JSON.stringify(result.errors));
  return result.values;
};

// Les edicions creen objectes nous, com el formulari: les dades inicials no es modifiquen.
const realEstateChanges = (edit: (drafts: OpportunityDrafts<RealEstateDraft>) => OpportunityDrafts<RealEstateDraft>) => {
  const initial = toDrafts(REAL_ESTATE_TYPE, REAL_ESTATE);
  const drafts = edit(initial);
  return buildChanges(REAL_ESTATE_TYPE, initial, drafts, fundingOf(drafts));
};

describe("toDrafts", () => {
  it("omple el formulari immobiliari amb les dades actuals, en el format dels camps", () => {
    const drafts = toDrafts(REAL_ESTATE_TYPE, REAL_ESTATE);

    expect(drafts.general).toEqual({
      title: "Construcción de bloque de pisos en Vilassar de Mar",
      description: "Construcción de un bloque de viviendas en Vilassar de Mar.",
      municipality: "Vilassar de Mar",
      province: "Barcelona",
      country: "España",
      images: [
        { id: 5, url: "/api/opportunities/31/images/5", position: 0 },
        { id: 6, url: "/api/opportunities/31/images/6", position: 1 },
      ],
    });
    expect(drafts.specific).toEqual({
      purpose: "construction",
      intended_use: "sale",
      asset_type: "residential",
      surface: "1.250,5",
      housing_units: "12",
      works_end: "2028-06-30",
      rental_start: "",
      location: { latitude: 41.5062, longitude: 2.3926 },
    });
    // La data límit, en hora de Madrid, com l'escriu el camp.
    expect(drafts.funding).toEqual({
      target: "1.000.000,00",
      minimum: "500,00",
      deadline: "2027-01-31T23:59",
      initial: "100.000,00",
    });
  });

  it("omple el pas «Empresa» i deixa buida l'aportació inicial si no n'hi ha", () => {
    const drafts = toDrafts(EQUITY_TYPE, BUSINESS);

    expect(drafts.specific).toEqual({ sector: "food_and_beverage", phase: "growth", valuation: "1.350.000,00" });
    expect(drafts.funding.initial).toBe("");
  });

  it("sense ubicació aproximada ni superfície amb decimals, deixa els camps com s'escriurien", () => {
    const drafts = toDrafts(REAL_ESTATE_TYPE, {
      ...REAL_ESTATE,
      real_estate: { ...REAL_ESTATE.real_estate!, surface_m2: "180.00", public_latitude: null, public_longitude: null },
    });

    expect(drafts.specific.surface).toBe("180");
    expect(drafts.specific.location).toBeNull();
  });
});

describe("buildChanges", () => {
  it("sense cap canvi no hi ha res a desar", () => {
    expect(realEstateChanges((drafts) => drafts)).toBeNull();
  });

  it("només envia el camp que canvia", () => {
    expect(realEstateChanges((drafts) => ({ ...drafts, general: { ...drafts.general, title: "  Bloque en Vilassar  " } }))).toEqual({
      update: { title: "Bloque en Vilassar" },
      files: [],
    });
  });

  it("un canvi a l'immoble envia l'immoble sencer, amb els camps que deixen d'aplicar buits", () => {
    const changes = realEstateChanges((drafts) => ({
      ...drafts,
      specific: { ...drafts.specific, asset_type: "commercial" },
    }));

    expect(changes?.update).toEqual({
      real_estate: {
        purpose: "construction",
        intended_use: "sale",
        asset_type: "commercial",
        surface_m2: "1250.50",
        planned_housing_units: null,
        estimated_works_end: "2028-06-30",
        estimated_rental_start: null,
        public_latitude: 41.5062,
        public_longitude: 2.3926,
      },
    });
  });

  it("canviar les condicions envia els imports en cèntims i la data en ISO", () => {
    const changes = realEstateChanges((drafts) => ({
      ...drafts,
      funding: { ...drafts.funding, target: "1.200.000", deadline: "2027-02-28T23:59" },
    }));

    expect(changes?.update).toEqual({ target_amount_cents: 120_000_000, deadline: "2027-02-28T22:59:00.000Z" });
  });

  it("buidar l'aportació inicial l'envia com a null perquè el backend la retorni al saldo", () => {
    const changes = realEstateChanges((drafts) => ({ ...drafts, funding: { ...drafts.funding, initial: "" } }));

    expect(changes?.update).toEqual({ initial_contribution_cents: null });
  });

  it("eliminar una imatge desada envia les que es conserven, en ordre", () => {
    const initial = toDrafts(REAL_ESTATE_TYPE, REAL_ESTATE);
    const drafts = { ...initial, general: { ...initial.general, images: [initial.general.images[1]] } };

    expect(buildChanges(REAL_ESTATE_TYPE, initial, drafts, fundingOf(drafts))).toEqual({ update: { image_ids: [6] }, files: [] });
  });

  it("afegir una imatge l'envia a part i no canvia les desades", () => {
    const initial = toDrafts(REAL_ESTATE_TYPE, REAL_ESTATE);
    const file = new File(["imatge"], "fachada.png", { type: "image/png" });
    const drafts = { ...initial, general: { ...initial.general, images: [...initial.general.images, file] } };

    expect(buildChanges(REAL_ESTATE_TYPE, initial, drafts, fundingOf(drafts))).toEqual({ update: {}, files: [file] });
  });

  it("canviar la valoració d'una empresarial envia les dades de l'empresa", () => {
    const initial = toDrafts(EQUITY_TYPE, BUSINESS);
    const drafts = { ...initial, specific: { ...initial.specific, valuation: "1.500.000" } };

    expect(buildChanges(EQUITY_TYPE, initial, drafts, fundingOf(drafts))?.update).toEqual({
      business: { sector: "food_and_beverage", phase: "growth", pre_investment_valuation_cents: 150_000_000 },
    });
  });

  it("si les condicions desades no es poden llegir (sense aportació mínima), ho envia tot menys el tipus", () => {
    const legacy = { ...REAL_ESTATE, minimum_contribution_cents: null };
    const initial = toDrafts(REAL_ESTATE_TYPE, legacy);
    const drafts = { ...initial, funding: { ...initial.funding, minimum: "500" } };

    const update = buildChanges(REAL_ESTATE_TYPE, initial, drafts, fundingOf(drafts))?.update;
    expect(Object.keys(update ?? {}).sort()).toEqual([
      "deadline",
      "description",
      "initial_contribution_cents",
      "location",
      "minimum_contribution_cents",
      "real_estate",
      "target_amount_cents",
      "title",
    ]);
  });
});
