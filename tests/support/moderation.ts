import type { ModerationOpportunityDetail, PendingAcquisition, PendingReview } from "../../src/store/useModerationStore";
import type { BusinessOpportunityGetResponse, RealEstateOpportunityGetResponse } from "../../src/store/useOpportunityStore";

// Les adquisicions del mockup.
export const GIRONA: PendingAcquisition = { id: 7, title: "Piso en Girona", type: "real_estate", target_amount_cents: 300_000_00, committed_cents: 300_000_00 };
export const BIOPACK: PendingAcquisition = { id: 44, title: "Expansión BioPack", type: "equity", target_amount_cents: 150_000_00, committed_cents: 150_000_00 };

export const realEstateDetail: RealEstateOpportunityGetResponse = {
  id: 7,
  user_id: 10,
  type: "real_estate",
  status: "published",
  title: "Piso en Girona",
  description: "Adquisición de un piso en el centro.\n\nZona céntrica con buena demanda de alquiler.",
  location: "Girona, Cataluña",
  cover_image_url: null,
  target_amount_cents: 300_000_00,
  committed_cents: 300_000_00,
  minimum_contribution_cents: 500_00,
  deadline: "2026-12-15T18:30:00.000Z",
  date_published: "2026-10-01T09:00:00.000Z",
  date_closed: null,
  created_at: "2026-09-25T10:00:00.000Z",
  updated_at: "2026-10-01T09:00:00.000Z",
  server_time: "2026-11-09T12:00:00.000Z",
  promoter: {
    user_id: 10,
    legal_name: "Promociones Mediterráneo S.L.",
    image_url: null,
    published_projects_count: 14,
    experience_years: 12,
    location: "Girona",
  },
  real_estate: {
    purpose: "acquisition",
    intended_use: "rental",
    asset_type: "residential",
    surface_m2: 90,
    planned_housing_units: 1,
    estimated_works_end: null,
    estimated_rental_start: null,
    public_latitude: null,
    public_longitude: null,
    images: [],
  },
};

export const businessDetail: BusinessOpportunityGetResponse = {
  id: 44,
  type: "equity",
  status: "published",
  title: "Expansión BioPack",
  description: "Envases compostables.",
  location: "Sabadell, Barcelona, España",
  cover_image_url: null,
  target_amount_cents: 150_000_00,
  committed_cents: 150_000_00,
  minimum_contribution_cents: 250_00,
  date_published: "2026-11-02T09:00:00.000Z",
  deadline: "2026-12-15T22:59:00.000Z",
  server_time: "2026-11-22T12:00:00.000Z",
  promoter: {
    user_id: 10,
    legal_name: "BioPack Solutions SL",
    image_url: null,
    published_projects_count: 2,
    experience_years: 6,
    location: "Sabadell, Barcelona, España",
  },
  business: { sector: "energy", phase: "growth", pre_investment_valuation_cents: 1_350_000_00, equity_offered: "10" },
};

// Les oportunitats pendents de revisió del mockup (US07.1).
export const BARRI_VELL: PendingReview = {
  id: 12, title: "Residencial del Barri Vell", type: "real_estate", promoter_legal_name: "Inversiones Mediterrània, S.L.", version: 1,
};
export const BIOPACK_REVIEW: PendingReview = {
  id: 13, title: "Expansión de BioPack", type: "equity", promoter_legal_name: "BioPack Iberia, S.L.", version: 1,
};

// La fitxa de moderació d'una pendent: encara sense publicar, amb la versió actual.
export const reviewDetail = (review: PendingReview, version = review.version): ModerationOpportunityDetail => ({
  ...(review.type === "real_estate" ? realEstateDetail : businessDetail),
  id: review.id,
  title: review.title,
  status: "draft",
  committed_cents: 0,
  version,
});
