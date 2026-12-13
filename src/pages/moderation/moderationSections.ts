import type { ModerationActivityType, ModerationSummary } from "../../store/useModerationStore";
import type { ICONS } from "../opportunities/common/OpportunityIcon";

export interface ModerationSection {
  activity: ModerationActivityType;
  title: string;
  // Etiqueta d'una activitat d'aquesta secció a «Actividades pendientes».
  activityLabel: string;
  to: string;
  icon: keyof typeof ICONS;
  // Història on es defineix la gestió de la llista.
  story: string;
  count: (summary: ModerationSummary) => number;
}

export const MODERATION_HOME = "/moderation";

// Les tres seccions del panell, en l'ordre de la US07.0.
export const MODERATION_SECTIONS: readonly ModerationSection[] = [
  {
    activity: "pending_review",
    title: "Pendientes de revisión",
    activityLabel: "Pendiente de revisión",
    to: "/moderation/reviews",
    icon: "search",
    story: "US07.1",
    count: (summary) => summary.pending_review_count,
  },
  {
    activity: "pending_acquisition",
    title: "Adquisiciones pendientes",
    activityLabel: "Adquisición pendiente",
    to: "/moderation/acquisitions",
    icon: "handshake",
    story: "US07.2",
    count: (summary) => summary.pending_acquisitions_count,
  },
  {
    activity: "failed_campaign",
    title: "Campañas fallidas",
    activityLabel: "Campaña fallida",
    to: "/moderation/failed-campaigns",
    icon: "warning",
    story: "US07.4",
    count: (summary) => summary.failed_campaigns_count,
  },
];

export const sectionFor = (activity: ModerationActivityType) =>
  MODERATION_SECTIONS.find((section) => section.activity === activity)!;
