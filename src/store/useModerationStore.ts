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

// «Campañas fallidas» està oculta fins a la US07.4 (moderationSections.ts): el panell, «Actividades
// pendientes» i l'indicador de «Mi espacio» només compten les revisions i les adquisicions.
const isShownActivity = (activity: ModerationActivity) => activity.activity_type !== "failed_campaign";
const shownPendingCount = (summary: ModerationSummary) =>
  summary.pending_review_count + summary.pending_acquisitions_count;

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

// Fitxa d'una oportunitat vista des de moderació: la mateixa que el detall públic, amb la versió
// actual (US07.1).
export type ModerationOpportunityDetail = (RealEstateOpportunityGetResponse | BusinessOpportunityGetResponse) & {
  version?: number;
};

// Una oportunitat pendent de revisió (backend: PendingReviewRead, US07.1). `version` és la que
// s'envia en decidir: si el promotor l'ha editada després, el backend respon `opportunity_changed`.
export interface PendingReview {
  id: number;
  title: string;
  type: OpportunityType;
  promoter_legal_name: string;
  version: number;
}

export type ReviewDecision = "approve" | "reject";

// Resultats de la decisió (US07.1, criteris 5, 6 i 8 a 11).
export const REVIEW_APPROVED = "Oportunidad aprobada y publicada correctamente.";
export const REVIEW_REJECTED = "Oportunidad rechazada correctamente.";
export const REVIEW_NOT_PENDING = "Esta oportunidad ya no está pendiente de revisión.";
export const REVIEW_CHANGED = "La oportunidad ha cambiado. Revisa los datos antes de continuar.";
export const REVIEW_DEADLINE_PASSED = "El plazo de esta oportunidad ya ha finalizado. No se puede publicar.";
export const REVIEW_FAILED = "No se ha podido guardar la decisión. Inténtalo de nuevo.";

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

// El mateix per a una oportunitat que ja no està pendent de revisió.
const withoutReview = (summary: ModerationSummary | null, id: number): ModerationSummary | null => {
  if (!summary) return summary;
  const activities = summary.activities.filter(
    (activity) => !(activity.activity_type === "pending_review" && activity.opportunity_id === id),
  );
  const removed = summary.activities.length - activities.length;
  return { ...summary, activities, pending_review_count: Math.max(0, summary.pending_review_count - removed) };
};

// Els 409 de la revisió porten `code` al costat de `detail`: és el que distingeix els conflictes.
const conflictCode = (error: ApiError): unknown =>
  typeof error.details === "object" && error.details !== null && "code" in error.details
    ? error.details.code
    : null;

// Només compta l'última consulta de cada recurs.
let latestSummaryRequest = 0;
let latestAcquisitionsRequest = 0;
let latestReviewsRequest = 0;
let latestDetailRequest = 0;
let completionRevision = 0;
let reviewRevision = 0;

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
  // «Pendientes de revisión» (US07.1).
  reviewsStatus: "idle" | RequestStatus;
  reviewsError: string;
  reviews: PendingReview[];
  fetchReviews: () => Promise<void>;
  // Oportunitat que s'està decidint: mentre n'hi ha una, no se n'envia cap altra.
  decidingId: number | null;
  reviewResult: CompletionResult | null;
  // Aprova o rebutja la versió consultada. Mai llança: retorna si s'ha desat la decisió.
  decideReview: (review: PendingReview, decision: ReviewDecision) => Promise<boolean>;
  resetReview: () => void;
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
      const summary = { ...data, activities: data.activities.filter(isShownActivity) };
      // L'indicador de «Mi espacio» compta les mateixes activitats que el panell (US07.1, criteri 7).
      set({ status: "success", summary, hasPending: shownPendingCount(data) > 0 });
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
  reviewsStatus: "idle",
  reviewsError: "",
  reviews: [],
  fetchReviews: async () => {
    const requestId = ++latestReviewsRequest;
    set({ reviewsStatus: "loading", reviewsError: "" });
    try {
      const data = await fintechGet<PendingReview[]>("/moderation/opportunities/pending", { signal: AbortSignal.timeout(5000) });
      if (requestId !== latestReviewsRequest) return;
      set({ reviewsStatus: "success", reviews: data });
    } catch (error: unknown) {
      if (requestId !== latestReviewsRequest) return;
      set({ reviewsStatus: "error", reviewsError: dataError(error), reviews: [] });
    }
  },
  decidingId: null,
  reviewResult: null,
  decideReview: async (review, decision) => {
    // Evita el doble enviament: una sola decisió alhora.
    if (get().decidingId !== null) return false;
    const revision = ++reviewRevision;
    const session = getSessionRevision();
    const isCurrent = () => revision === reviewRevision && session === getSessionRevision();
    set({ decidingId: review.id, reviewResult: null });
    // Ja no està pendent: surt de la llista i del recompte del panell.
    const removeFromLists = () =>
      set((state) => ({
        reviews: state.reviews.filter((item) => item.id !== review.id),
        summary: withoutReview(state.summary, review.id),
      }));
    const fail = (message: string) => set({ reviewResult: { kind: "error", message } });
    try {
      await fintechPost(`/moderation/opportunities/${review.id}/${decision}`, { version: review.version }, { skipSessionRedirect: true });
      if (!isCurrent()) return false;
      removeFromLists();
      set({ reviewResult: { kind: "success", message: decision === "approve" ? REVIEW_APPROVED : REVIEW_REJECTED } });
      return true;
    } catch (error: unknown) {
      // Una resposta antiga no pot modificar dades ni expulsar una sessió nova.
      if (!isCurrent()) return false;
      if (error instanceof ApiError && error.status === 401) {
        set({ decidingId: null });
        window.dispatchEvent(new Event(SESSION_EXPIRED));
        return false;
      }
      if (error instanceof ApiError && error.status === 403) {
        // El compte ja no és moderador: la pàgina denega l'accés sense missatge.
        set({ reviewsStatus: "error", reviewsError: MODERATION_FORBIDDEN });
        return false;
      }
      const code = error instanceof ApiError && error.status === 409 ? conflictCode(error) : null;
      if (code === "not_pending") {
        // Es conserva la primera decisió o la cancel·lació; la llista deixa de mostrar-la.
        removeFromLists();
        fail(REVIEW_NOT_PENDING);
      } else if (code === "opportunity_changed") {
        // Continua pendent: es torna a llegir la llista per decidir sobre la versió nova.
        fail(REVIEW_CHANGED);
        void get().fetchReviews();
      } else if (code === "deadline_passed") {
        // Continua pendent i es pot rebutjar.
        fail(REVIEW_DEADLINE_PASSED);
      } else {
        fail(REVIEW_FAILED);
        // Si ja no existeix, es torna a llegir la llista perquè no hi quedi.
        if (error instanceof ApiError && error.status === 404) void get().fetchReviews();
      }
      return false;
    } finally {
      if (revision === reviewRevision) set({ decidingId: null });
    }
  },
  resetReview: () => {
    reviewRevision++;
    set({ decidingId: null, reviewResult: null });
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
      // Una pendent de revisió es decideix sobre la versió que s'ha consultat a la fitxa.
      const { version } = data;
      set((state) => ({
        detailStatus: "success",
        detail: data,
        reviews: version === undefined
          ? state.reviews
          : state.reviews.map((item) => (item.id === data.id ? { ...item, version } : item)),
      }));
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
      // No es llegeix `has_pending_moderation` de /auth/me: el backend hi compta les campanyes
      // fallides, que el panell no mostra.
      const summary = await fintechGet<ModerationSummary>("/moderation/summary", { signal: AbortSignal.timeout(5000) });
      set({ hasPending: shownPendingCount(summary) > 0 });
    } catch {
      // Si no es pot saber, el botó es mostra sense indicador.
      set({ hasPending: false });
    }
  },
}));
