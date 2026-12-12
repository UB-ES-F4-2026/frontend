import { create } from "zustand";
import { ApiError, fintechGet, type RequestStatus } from "../service/api";
import type {
  BusinessOpportunityGetResponse,
  OpportunityType,
  RealEstateOpportunityGetResponse,
} from "./useOpportunityStore";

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

// Una adquisició finançada pendent de completar (backend: AcquisitionRead, US07.2).
export interface PendingAcquisition {
  id: number;
  title: string;
  type: OpportunityType;
  target_amount_cents: number;
  committed_cents: number;
}

// Fitxa d'una oportunitat vista des de moderació: la mateixa que el detall públic.
export type ModerationOpportunityDetail = RealEstateOpportunityGetResponse | BusinessOpportunityGetResponse;

// Error de les llistes de moderació i del detall superposat (US07.2, criteri 9).
export const MODERATION_DATA_ERROR = "No se han podido cargar los datos. Inténtalo de nuevo.";

// Només compta l'última consulta de cada recurs.
let latestSummaryRequest = 0;
let latestAcquisitionsRequest = 0;
let latestDetailRequest = 0;

// 403: el backend no reconeix el compte com a moderador. 401: SessionManager ja porta al login.
const dataError = (error: unknown) =>
  error instanceof ApiError && error.status === 403
    ? MODERATION_FORBIDDEN
    : error instanceof ApiError && error.status === 401 ? "" : MODERATION_DATA_ERROR;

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
  // «Adquisiciones pendientes» (US07.2).
  acquisitionsStatus: "idle" | RequestStatus;
  acquisitionsError: string;
  acquisitions: PendingAcquisition[];
  fetchAcquisitions: () => Promise<void>;
  // Detall superposat, només de consulta.
  detailStatus: "idle" | RequestStatus;
  detailError: string;
  detail: ModerationOpportunityDetail | null;
  fetchDetail: (id: number) => Promise<void>;
  closeDetail: () => void;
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
  acquisitionsStatus: "idle",
  acquisitionsError: "",
  acquisitions: [],
  fetchAcquisitions: async () => {
    const requestId = ++latestAcquisitionsRequest;
    set({ acquisitionsStatus: "loading", acquisitionsError: "" });
    try {
      const data = await fintechGet<PendingAcquisition[]>("/moderation/acquisitions", { signal: AbortSignal.timeout(5000) });
      if (requestId !== latestAcquisitionsRequest) return;
      set({ acquisitionsStatus: "success", acquisitions: data });
    } catch (error: unknown) {
      if (requestId !== latestAcquisitionsRequest) return;
      set({ acquisitionsStatus: "error", acquisitionsError: dataError(error), acquisitions: [] });
    }
  },
  detailStatus: "idle",
  detailError: "",
  detail: null,
  fetchDetail: async (id) => {
    const requestId = ++latestDetailRequest;
    set({ detailStatus: "loading", detailError: "", detail: null });
    try {
      // Ruta de moderació: serveix la fitxa encara que l'oportunitat ja no sigui pública.
      const data = await fintechGet<ModerationOpportunityDetail>(`/moderation/opportunities/${id}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (requestId !== latestDetailRequest) return;
      set({ detailStatus: "success", detail: data });
    } catch (error: unknown) {
      if (requestId !== latestDetailRequest) return;
      set({ detailStatus: "error", detailError: dataError(error), detail: null });
    }
  },
  closeDetail: () => {
    // Una resposta que arribi després de tancar no torna a obrir res.
    latestDetailRequest++;
    set({ detailStatus: "idle", detailError: "", detail: null });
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
