import { create } from "zustand";
import { ApiError, fintechPost, notifySessionExpired, type RequestStatus } from "../service/api";
import { getSessionRevision } from "./useAuthStore";
import { useDistributionHistoryStore } from "./useDistributionHistoryStore";
import { useWalletStore } from "./useWalletStore";

// «Repartir fondos» (US08.1): l'entitat promotora reparteix un import entre els inversors d'una
// oportunitat amb l'adquisició completada. L'import surt del seu saldo disponible.

export const DISTRIBUTION_ERRORS = {
  invalid_amount: "Introduce un importe válido.",
  insufficient_balance: "No tienes saldo disponible suficiente.",
  failed: "No se ha podido realizar el reparto. Inténtalo de nuevo.",
} as const;

// `key_reused`: la clau d'idempotència ja s'ha fet servir amb un altre import. Es mostra l'error
// genèric i el diàleg en genera una de nova per al reintent.
// `unconfirmed`: no hi ha hagut resposta del backend (xarxa, 502, 503 o 504) ni després dels
// reintents. No se sap si ha repartit; tornar-ho a provar amb la mateixa clau no ho farà dues vegades.
// Un 500 sí que és del backend, que desfà tot el repartiment: és `failed`.
export type DistributionError =
  | "invalid_amount"
  | "insufficient_balance"
  | "key_reused"
  | "failed"
  | "unconfirmed"
  | "session_expired";

const MESSAGES: Record<DistributionError, string> = {
  invalid_amount: DISTRIBUTION_ERRORS.invalid_amount,
  insufficient_balance: DISTRIBUTION_ERRORS.insufficient_balance,
  key_reused: DISTRIBUTION_ERRORS.failed,
  failed: DISTRIBUTION_ERRORS.failed,
  unconfirmed: DISTRIBUTION_ERRORS.failed,
  // SessionManager ja porta al login: el diàleg no mostra res.
  session_expired: "",
};

// Esperes abans de cada reintent automàtic quan no se sap si el repartiment s'ha fet.
export const DISTRIBUTION_RETRY_DELAYS_MS = [1_000, 3_000] as const;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Resultat d'un repartiment (backend: DistributionResultRead), sense dades dels altres inversors.
export interface DistributionOutcome {
  amount_cents: number;
  // Comptes entre els quals s'ha repartit, inclosa l'entitat si hi ha invertit; null si la
  // resposta no el porta.
  investors_count: number | null;
  // Part que ha tornat a l'entitat com a inversora; 0 si no hi ha invertit.
  promoter_share_cents: number;
  // Saldo disponible de l'entitat després del repartiment; null si la resposta no el porta vàlid.
  available_cents: number | null;
}

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

// Els 409 porten `code` al costat de `detail`: és el que distingeix els conflictes.
const conflictCode = (error: ApiError): unknown =>
  typeof error.details === "object" && error.details !== null && "code" in error.details
    ? error.details.code
    : null;

// Respostes del proxy quan el backend no respon: el repartiment pot haver-se confirmat igualment.
const NO_BACKEND_RESPONSE = new Set([502, 503, 504]);

const toDistributionError = (error: unknown): DistributionError => {
  // Sense resposta del backend, pot haver confirmat el repartiment i haver-se perdut la resposta.
  if (!(error instanceof ApiError) || NO_BACKEND_RESPONSE.has(error.status)) return "unconfirmed";
  if (error.status === 401) return "session_expired";
  if (error.status === 422) return "invalid_amount";
  if (error.status === 409) {
    const code = conflictCode(error);
    if (code === "insufficient_balance") return "insufficient_balance";
    if (code === "idempotency_key_reused") return "key_reused";
  }
  // 403, 404, el 409 d'una adquisició no completada o un 500: el backend no ha repartit.
  return "failed";
};

interface DistributionState {
  status: "idle" | RequestStatus;
  error: DistributionError | null;
  // Missatge de l'error; "" amb la sessió caducada.
  details: string;
  // Reparteix `amountCents` amb la clau `idempotencyKey`: amb la mateixa clau i el mateix import,
  // un reintent no reparteix dues vegades. Mai llança: retorna null si falla.
  distribute: (opportunityId: number, amountCents: number, idempotencyKey: string) => Promise<DistributionOutcome | null>;
  // Descarta el repartiment en curs i el seu error: la seva resposta ja no s'aplicarà.
  reset: () => void;
}

let revision = 0;

export const useDistributionStore = create<DistributionState>((set, get) => ({
  status: "idle",
  error: null,
  details: "",
  distribute: async (opportunityId, amountCents, idempotencyKey) => {
    // Evita repartir dues vegades amb un doble clic a «Confirmar reparto».
    if (get().status === "loading") return null;
    const current = ++revision;
    // El repartiment pertany a la sessió que l'inicia: si mentrestant s'ha tancat o ha entrat un
    // altre compte, la resposta no pot tocar el diàleg ni el saldo.
    const session = getSessionRevision();
    const isCurrent = () => {
      if (current === revision && session === getSessionRevision()) return true;
      // Ha canviat la sessió: el diàleg no es queda en «loading».
      if (current === revision) set({ status: "idle", error: null, details: "" });
      return false;
    };
    set({ status: "loading", error: null, details: "" });
    let data: unknown;
    for (let attempt = 0; ; attempt++) {
      try {
        // El client no avisa SessionManager d'un 401: el d'una sessió anterior tancaria la nova.
        data = await fintechPost<unknown>(
          `/opportunities/${opportunityId}/distributions`,
          { amount_cents: amountCents, idempotency_key: idempotencyKey },
          { skipSessionRedirect: true },
        );
        break;
      } catch (error: unknown) {
        if (!isCurrent()) return null;
        // Sense resposta no se sap si s'ha repartit: es torna a enviar amb la mateixa clau. El
        // backend retorna el repartiment que ja havia fet, o el fa ara, però mai dues vegades.
        const kind = toDistributionError(error);
        const delay = DISTRIBUTION_RETRY_DELAYS_MS[attempt];
        if (kind === "unconfirmed" && delay !== undefined) {
          await wait(delay);
          if (!isCurrent()) return null;
          continue;
        }
        set({ status: "error", error: kind, details: MESSAGES[kind] });
        // La sessió que ha repartit és l'actual i ha caducat: SessionManager porta al login.
        if (kind === "session_expired") notifySessionExpired();
        // El saldo llegit ja no és vigent: es torna a llegir perquè el formulari mostri l'actual.
        if (kind === "insufficient_balance") void useWalletStore.getState().fetchBalance();
        return null;
      }
    }
    if (!isCurrent()) return null;
    const result = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    // El saldo que retorna el backend ja inclou la part que torna a l'entitat com a inversora.
    const wallet = useWalletStore.getState();
    const balance = wallet.applyBalance(result.wallet);
    // Resposta inesperada: el repartiment s'ha fet, però el saldo s'ha de tornar a llegir.
    if (!balance) void wallet.fetchBalance();
    // L'historial de la targeta (US08.2) es torna a llegir perquè inclogui aquest repartiment.
    useDistributionHistoryStore.getState().refreshHistory(opportunityId);
    set({ status: "success", error: null, details: "" });
    return {
      amount_cents: amountCents,
      investors_count: isCount(result.investors_count) ? result.investors_count : null,
      promoter_share_cents: isCount(result.promoter_share_cents) ? result.promoter_share_cents : 0,
      available_cents: balance?.available_cents ?? null,
    };
  },
  reset: () => {
    revision++;
    set({ status: "idle", error: null, details: "" });
  },
}));
