import type { PromoterOpportunity } from "../../store/useOpportunityStore";
import { formatShortDate } from "../opportunities/common/opportunityStatus";

// «Publicada el 2 nov 2026», o «Creada el …» mentre està pendent de revisió.
export const publicationLabel = (opportunity: PromoterOpportunity) =>
  opportunity.date_published
    ? `Publicada el ${formatShortDate(opportunity.date_published)}`
    : `Creada el ${formatShortDate(opportunity.created_at)}`;

// Identificadors de la targeta, perquè la pàgina hi pugui tornar el focus.
export const opportunityTitleId = (id: number) => `my-opportunity-${id}`;
export const distributeButtonId = (id: number) => `distribute-funds-${id}`;
