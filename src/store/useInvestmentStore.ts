import { create } from "zustand";
import { ApiError, fintechGet, fintechPost, notifySessionExpired, type RequestStatus } from "../service/api";
import { getSessionRevision } from "./useAuthStore";
import type { FundingStatus, OpportunityType } from "./useOpportunityStore";
import { useWalletStore } from "./useWalletStore";

// Estat actual de l'oportunitat d'una inversió (backend: CommitmentOpportunityRead).
export interface InvestmentOpportunity {
  id: number;
  title: string;
  type: OpportunityType;
  // L'estat d'ara, no el que tenia en invertir.
  funding_status: FundingStatus;
  target_amount_cents: number;
  committed_cents: number;
  deadline: string;
  // Una aportació inicial a una oportunitat pròpia pendent de revisió no té detall públic.
  is_public: boolean;
}

// Un compromís reservat de l'usuari (backend: UserCommitmentRead). Cada aportació va per separat.
export interface Investment {
  id: number;
  amount_cents: number;
  created_at: string;
  // Percentatge ja multiplicat per 100, com a text (Decimal); null en les immobiliàries.
  estimated_equity: number | string | null;
  // Si ara es pot retirar: oportunitat en finançament, abans del tancament, sense l'objectiu
  // assolit i que no sigui l'aportació inicial del promotor. Ho decideix el backend.
  can_retire: boolean;
  opportunity: InvestmentOpportunity;
}

// Una aportació a una inversió completada (backend: ContributionRead).
export interface Contribution {
  id: number;
  amount_cents: number;
  created_at: string;
}

// Un repartiment rebut (backend: ReceivedDistributionRead). `amount_cents` és la part de l'usuari,
// mai el total repartit; `created_at` és el moment del repartiment.
export interface ReceivedDistribution {
  id: number;
  amount_cents: number;
  created_at: string;
}

// Una inversió en una oportunitat amb l'adquisició completada (backend: UserInvestmentRead, US08.3).
// N'hi ha una per oportunitat: totes les aportacions completades hi van agrupades, perquè els
// repartiments es calculen per compte i oportunitat.
export interface CompletedInvestment {
  opportunity: InvestmentOpportunity;
  completed_at: string;
  // Sobre el total invertit; null en les immobiliàries.
  estimated_equity: number | string | null;
  invested_cents: number;
  // Suma de `distributions`; 0 si encara no se n'ha rebut cap.
  received_cents: number;
  // Les dues llistes, del més recent al més antic.
  contributions: Contribution[];
  distributions: ReceivedDistribution[];
}

export interface InvestmentsSummary {
  // Suma dels compromisos reservats: coincideix amb el saldo compromès de «Mi saldo».
  total_committed_cents: number;
  // Compromisos reservats, no inversions completades.
  commitments_count: number;
  // Compromisos en oportunitats en finançament: dos a la mateixa oportunitat compten dos.
  in_funding_count: number;
  // Totals de les inversions completades.
  total_invested_cents: number;
  total_received_cents: number;
}

// Resposta de GET /api/me/commitments: els compromisos reservats (del més recent al més antic) i
// les inversions completades (de l'adquisició completada més recent a la més antiga), per separat.
export interface Investments {
  summary: InvestmentsSummary;
  commitments: Investment[];
  investments: CompletedInvestment[];
}

// Resposta de POST /api/opportunities/{id}/commitments/{commitment_id}/retire
// (backend: RetireCommitmentResultRead). El saldo es valida al store del wallet.
interface RetireCommitmentResult {
  commitment: { id: number; amount_cents: number; retired_at: string };
  opportunity: { id: number; target_amount_cents: number; committed_cents: number };
  wallet: unknown;
}

export const INVESTMENTS_ERROR = "No se han podido cargar tus inversiones.";
export const RETIRE_NOT_ALLOWED = "Este compromiso ya no se puede retirar.";
export const RETIRE_ERROR = "No se ha podido retirar el compromiso. Inténtalo de nuevo.";

const toRetireError = (error: unknown): string => {
  if (!(error instanceof ApiError)) return RETIRE_ERROR;
  switch (error.status) {
    // SessionManager ja porta al login: no cal cap missatge.
    case 401:
      return "";
    // 409: ja retirat, aportació inicial, tancada o objectiu assolit. 404: ja no és de l'usuari
    // o no existeix. En tots els casos aquest compromís ja no es pot retirar.
    case 404:
    case 409:
      return RETIRE_NOT_ALLOWED;
    default:
      return RETIRE_ERROR;
  }
};

const isCents = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const isDate = (value: unknown): value is string => typeof value === "string" && !Number.isNaN(Date.parse(value));

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

// Una aportació o un repartiment rebut: identificador, import positiu i data.
const isEntry = (value: unknown): value is Contribution => {
  if (!isObject(value)) return false;
  const { id, amount_cents, created_at } = value;
  return Number.isSafeInteger(id) && isCents(amount_cents) && amount_cents > 0 && isDate(created_at);
};

const isCompletedInvestment = (value: unknown): value is CompletedInvestment => {
  if (!isObject(value) || !isObject(value.opportunity) || !isDate(value.completed_at)) return false;
  const { invested_cents, received_cents, contributions, distributions } = value;
  return isCents(invested_cents) && isCents(received_cents)
    && Array.isArray(contributions) && contributions.length > 0 && contributions.every(isEntry)
    && Array.isArray(distributions) && distributions.every(isEntry);
};

// Comprova el que hi afegeix la US08.3. Sense `investments` (un backend anterior) o amb un import
// no vàlid, els totals invertits i rebuts serien falsos: la resposta es tracta com un error.
const parseInvestments = (data: unknown): Investments | null => {
  if (!isObject(data) || !isObject(data.summary)) return null;
  const { summary, commitments, investments } = data;
  if (!isCents(summary.total_invested_cents) || !isCents(summary.total_received_cents)) return null;
  if (!Array.isArray(commitments) || !Array.isArray(investments) || !investments.every(isCompletedInvestment)) return null;
  return data as unknown as Investments;
};

// La part del resum que depèn dels compromisos reservats, com la calcula el backend a
// GET /api/me/commitments. Recalcular-la (en lloc de restar) evita descomptar dues vegades una
// aportació que una consulta posterior a la retirada ja no incloïa. Els totals de les inversions
// completades no canvien en retirar un compromís.
const summarize = (commitments: Investment[]) => ({
  total_committed_cents: commitments.reduce((total, item) => total + item.amount_cents, 0),
  commitments_count: commitments.length,
  in_funding_count: commitments.filter((item) => item.opportunity.funding_status === "in_funding").length,
});

// Només compta l'última consulta.
let latestRequest = 0;
// El mateix per a les retirades: una resposta que arriba després de tancar el diàleg es descarta.
let retireRevision = 0;

interface InvestmentState {
  status: "idle" | RequestStatus;
  // "" amb la sessió caducada: SessionManager ja porta al login.
  details: string;
  investments: Investments | null;
  fetchInvestments: () => Promise<void>;
  // Torna a llegir la llista sense mostrar la càrrega; si falla, conserva la que hi ha.
  refreshInvestments: () => Promise<void>;
  retireStatus: "idle" | RequestStatus;
  // "" amb la sessió caducada: SessionManager ja porta al login.
  retireDetails: string;
  // Retira una aportació sencera. Mai llança: retorna null si no s'ha retirat.
  retireCommitment: (investment: Investment) => Promise<Investment | null>;
  // Descarta la retirada en curs i el seu error.
  resetRetirement: () => void;
}

export const useInvestmentStore = create<InvestmentState>((set, get) => ({
  status: "idle",
  details: "",
  investments: null,
  fetchInvestments: async () => {
    const requestId = ++latestRequest;
    set({ status: "loading", details: "" });
    try {
      const data = await fintechGet<unknown>("/me/commitments", { signal: AbortSignal.timeout(5000) });
      if (requestId !== latestRequest) return;
      const investments = parseInvestments(data);
      if (!investments) throw new Error("Respuesta de inversiones no válida");
      set({ status: "success", investments });
    } catch (error: unknown) {
      if (requestId !== latestRequest) return;
      const details = error instanceof ApiError && error.status === 401 ? "" : INVESTMENTS_ERROR;
      set({ status: "error", details, investments: null });
    }
  },
  refreshInvestments: async () => {
    // Sense llista carregada no hi ha res a refrescar: la pàgina ja la demana en obrir-se.
    if (get().status !== "success") return;
    const requestId = ++latestRequest;
    try {
      const data = await fintechGet<unknown>("/me/commitments", { signal: AbortSignal.timeout(5000) });
      if (requestId !== latestRequest || get().status !== "success") return;
      const investments = parseInvestments(data);
      if (investments) set({ investments });
    } catch {
      // La llista que es mostra continua sent vàlida fins a la propera consulta.
    }
  },

  retireStatus: "idle",
  retireDetails: "",
  retireCommitment: async (investment) => {
    // Evita retirar dues vegades amb un doble clic a «Confirmar retirada».
    if (get().retireStatus === "loading") return null;
    const revision = ++retireRevision;
    // La retirada pertany a la sessió que la inicia: si mentrestant s'ha tancat o ha entrat un
    // altre compte, la resposta no pot tocar el saldo ni les inversions de la sessió nova.
    const session = getSessionRevision();
    const sameSession = () => session === getSessionRevision();
    set({ retireStatus: "loading", retireDetails: "" });
    try {
      const { opportunity } = investment;
      // El client no avisa SessionManager d'un 401: el 401 d'una sessió anterior tancaria la nova.
      const data = await fintechPost<RetireCommitmentResult>(
        `/opportunities/${opportunity.id}/commitments/${investment.id}/retire`,
        undefined,
        { skipSessionRedirect: true },
      );
      if (!sameSession()) {
        if (revision === retireRevision) set({ retireStatus: "idle", retireDetails: "" });
        return null;
      }
      // El saldo i el capital ja han canviat al backend: s'apliquen encara que el diàleg s'hagi tancat.
      useWalletStore.getState().applyBalance(data?.wallet);

      const current = get().investments;
      const funding = data?.opportunity;
      const validFunding = isCents(funding?.committed_cents) && isCents(funding?.target_amount_cents);
      if (current && validFunding) {
        // Una consulta anterior a la retirada encara inclouria l'aportació: es descarta.
        latestRequest++;
        // Només surt l'aportació retirada; les altres de la mateixa oportunitat hi continuen
        // amb el capital i el progrés nous.
        const commitments = current.commitments
          .filter((item) => item.id !== investment.id)
          .map((item) =>
            item.opportunity.id === opportunity.id
              ? {
                  ...item,
                  opportunity: {
                    ...item.opportunity,
                    committed_cents: funding.committed_cents,
                    target_amount_cents: funding.target_amount_cents,
                  },
                }
              : item,
          );
        set({
          status: "success",
          details: "",
          investments: { ...current, summary: { ...current.summary, ...summarize(commitments) }, commitments },
        });
      } else {
        // Resposta inesperada o llista no carregada: la retirada s'ha fet, es torna a llegir.
        void get().fetchInvestments();
      }

      if (revision === retireRevision) {
        set({ retireStatus: "success", retireDetails: "" });
      }
      return investment;
    } catch (error: unknown) {
      if (!sameSession()) {
        if (revision === retireRevision) set({ retireStatus: "idle", retireDetails: "" });
        return null;
      }
      if (revision === retireRevision) {
        set({ retireStatus: "error", retireDetails: toRetireError(error) });
      }
      // La sessió que ha fet la retirada és l'actual i ha caducat: com qualsevol altra petició.
      if (error instanceof ApiError && error.status === 401) notifySessionExpired();
      // La llista ja no reflecteix l'estat real: es torna a llegir perquè l'aportació deixi
      // de mostrar el botó. El saldo i el capital no han canviat.
      if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
        void get().refreshInvestments();
      }
      return null;
    }
  },
  resetRetirement: () => {
    retireRevision++;
    set({ retireStatus: "idle", retireDetails: "" });
  },
}));
