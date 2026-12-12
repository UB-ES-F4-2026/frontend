import { create } from "zustand";
import { ApiError, fintechGet, type RequestStatus } from "../service/api";
import type { OpportunityType } from "./useOpportunityStore";

// Tipus d'activitat pendent del panell de moderació (backend: app/core/moderation.py).
export type ModerationActivityType = "pending_review" | "pending_acquisition" | "failed_campaign";

// Una oportunitat que requereix la intervenció d'un moderador (backend: ModerationActivityRead).
export interface ModerationActivity {
  opportunity_id: number;
  title: string;
  opportunity_type: OpportunityType;
  activity_type: ModerationActivityType;
}

// Resposta de GET /api/moderation/summary: recomptes per secció i les activitats de les tres,
// barrejades i de la modificada més recentment a la més antiga.
export interface ModerationSummary {
  pending_review_count: number;
  pending_acquisitions_count: number;
  failed_campaigns_count: number;
  activities: ModerationActivity[];
}

export const MODERATION_ERROR = "No se han podido cargar las tareas de moderación. Inténtalo de nuevo.";
// El backend no reconeix el compte com a moderador (403).
export const MODERATION_FORBIDDEN = "forbidden";

// Només compta l'última consulta del resum.
let latestSummaryRequest = 0;

interface ModerationState {
  status: "idle" | RequestStatus;
  // MODERATION_ERROR, MODERATION_FORBIDDEN, o "" amb la sessió caducada (SessionManager porta al login).
  error: string;
  // null mentre no hi ha dades vàlides: un error mai es mostra com a recomptes a 0.
  summary: ModerationSummary | null;
  fetchSummary: () => Promise<void>;
  // Indicador del botó «Panel de moderación» a «Mi espacio».
  hasPending: boolean;
  fetchPendingIndicator: () => Promise<void>;
}

export const useModerationStore = create<ModerationState>((set) => ({
  status: "idle",
  error: "",
  summary: null,
  fetchSummary: async () => {
    const requestId = ++latestSummaryRequest;
    set({ status: "loading", error: "", summary: null });
    try {
      const data = await fintechGet<ModerationSummary>("/moderation/summary", { signal: AbortSignal.timeout(5000) });
      if (requestId !== latestSummaryRequest) return;
      set({ status: "success", summary: data });
    } catch (error: unknown) {
      if (requestId !== latestSummaryRequest) return;
      const message = !(error instanceof ApiError)
        ? MODERATION_ERROR
        : error.status === 403
          ? MODERATION_FORBIDDEN
          : error.status === 401 ? "" : MODERATION_ERROR;
      set({ status: "error", error: message, summary: null });
    }
  },
  hasPending: false,
  fetchPendingIndicator: async () => {
    try {
      // El backend afegeix a /auth/me si hi ha activitats pendents, només per als moderadors.
      const me = await fintechGet<{ has_pending_moderation?: boolean }>("/auth/me", { signal: AbortSignal.timeout(5000) });
      set({ hasPending: me?.has_pending_moderation === true });
    } catch {
      // Si no es pot saber, el botó es mostra sense indicador.
      set({ hasPending: false });
    }
  },
}));
