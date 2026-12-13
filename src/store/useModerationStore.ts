import { create } from "zustand";
import { ApiError, fintechGet, fintechPost, SESSION_EXPIRED, type RequestStatus } from "../service/api";
import { getSessionRevision } from "./useAuthStore";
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

// Resultat de completar una adquisició (US07.2, criteris 6 a 8).
export const ACQUISITION_COMPLETED = "La adquisición se ha completado correctamente.";
export const ACQUISITION_ALREADY_COMPLETED = "Esta adquisición ya se ha completado.";
export const ACQUISITION_FAILED = "No se ha podido completar la adquisición. Inténtalo de nuevo.";

export interface CompletionResult {
  kind: "success" | "error";
  message: string;
}

// Treu una adquisició completada del resum del panell, si ja està carregat: el recompte
// d'«Adquisiciones pendientes» reflecteix el canvi sense esperar la propera consulta.
const withoutAcquisition = (summary: ModerationSummary | null, id: number): ModerationSummary | null => {
  if (!summary) return summary;
  const activities = summary.activities.filter(
    (activity) => !(activity.activity_type === "pending_acquisition" && activity.opportunity_id === id),
  );
  const removed = summary.activities.length - activities.length;
  return { ...summary, activities, pending_acquisitions_count: Math.max(0, summary.pending_acquisitions_count - removed) };
};

// Només compta l'última consulta de cada recurs.
let latestSummaryRequest = 0;
let latestAcquisitionsRequest = 0;
let latestDetailRequest = 0;
let completionRevision = 0;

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
  // Adquisició que s'està completant: mentre n'hi ha una, no se n'envia cap altra.
  completingId: number | null;
  completion: CompletionResult | null;
  // Confirma l'operació externa i completa l'adquisició. Mai llança: retorna si s'ha completat.
  completeAcquisition: (id: number) => Promise<boolean>;
  resetCompletion: () => void;
  // Detall superposat, només de consulta.
  detailStatus: "idle" | RequestStatus;
  detailError: string;
  detail: ModerationOpportunityDetail | null;
  fetchDetail: (id: number) => Promise<void>;
  closeDetail: () => void;
}

export const useModerationStore = create<ModerationState>((set, get) => ({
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
  completingId: null,
  completion: null,
  completeAcquisition: async (id) => {
    // Evita el doble enviament: un sol procés de compleció alhora.
    if (get().completingId !== null) return false;
    const revision = ++completionRevision;
    const session = getSessionRevision();
    const isCurrent = () => revision === completionRevision && session === getSessionRevision();
    set({ completingId: id, completion: null });
    // L'adquisició ja no és pendent: surt de la llista i del recompte del panell.
    const removeFromLists = () =>
      set((state) => ({
        acquisitions: state.acquisitions.filter((item) => item.id !== id),
        summary: withoutAcquisition(state.summary, id),
      }));
    try {
      // Procediment acordat (backend #148): el moderador confirma que l'operació externa s'ha completat.
      await fintechPost(`/moderation/acquisitions/${id}/complete`, { external_operation_confirmed: true }, { skipSessionRedirect: true });
      if (!isCurrent()) return false;
      removeFromLists();
      set({ completion: { kind: "success", message: ACQUISITION_COMPLETED } });
      return true;
    } catch (error: unknown) {
      // Una resposta antiga no pot modificar dades ni expulsar una sessió nova.
      if (!isCurrent()) return false;
      if (error instanceof ApiError && error.status === 401) {
        set({ completingId: null });
        window.dispatchEvent(new Event(SESSION_EXPIRED));
        return false;
      }
      if (error instanceof ApiError && error.status === 403) {
        // El compte ja no és moderador: la pàgina denega l'accés sense missatge.
        set({ acquisitionsStatus: "error", acquisitionsError: MODERATION_FORBIDDEN });
        return false;
      }
      if (error instanceof ApiError && error.status === 409 && error.message === "Acquisition already completed") {
        // No es torna a executar res al backend; la llista deixa de mostrar-la.
        removeFromLists();
        set({ completion: { kind: "error", message: ACQUISITION_ALREADY_COMPLETED } });
        return false;
      }
      set({ completion: { kind: "error", message: ACQUISITION_FAILED } });
      // Si ja no està pendent o no existeix, es torna a llegir la llista perquè no hi quedi.
      if (error instanceof ApiError && (error.status === 404 || error.message === "Acquisition not pending")) {
        void get().fetchAcquisitions();
      }
      return false;
    } finally {
      if (revision === completionRevision) set({ completingId: null });
    }
  },
  resetCompletion: () => {
    completionRevision++;
    set({ completingId: null, completion: null });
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
