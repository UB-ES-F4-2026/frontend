import { create } from "zustand";
import { ApiError, fintechGet, notifySessionExpired, type RequestStatus } from "../service/api";
import { getSessionRevision } from "./useAuthStore";

// Historial de repartiments de les oportunitats pròpies (US08.2). Cada targeta de «Mis
// oportunidades» carrega el seu: l'error d'una no afecta les altres.

// Un repartiment fet (backend: DistributionRead). `amount_cents` és el total repartit, mai la part
// d'un inversor.
export interface Distribution {
  id: number;
  amount_cents: number;
  created_at: string;
}

export interface DistributionHistory {
  status: RequestStatus;
  // Missatge de l'error; "" amb la sessió caducada.
  details: string;
  // Del més recent al més antic, en l'ordre en què els envia el backend.
  distributions: Distribution[];
}

export const DISTRIBUTION_HISTORY_ERROR = "No se han podido cargar los repartos.";

const isPositiveInteger = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

const parseDistribution = (data: unknown): Distribution | null => {
  if (typeof data !== "object" || data === null) return null;
  const { id, amount_cents, created_at } = data as Record<string, unknown>;
  if (!isPositiveInteger(id) || !isPositiveInteger(amount_cents)) return null;
  if (typeof created_at !== "string" || Number.isNaN(Date.parse(created_at))) return null;
  return { id, amount_cents, created_at };
};

// Un sol element no vàlid invalida la resposta: sense ell, el total repartit seria fals.
const parseHistory = (data: unknown): Distribution[] | null => {
  if (!Array.isArray(data)) return null;
  const distributions = data.map(parseDistribution);
  return distributions.every((item) => item !== null) ? distributions : null;
};

interface DistributionHistoryState {
  // Per identificador d'oportunitat; només hi ha les que es mostren.
  histories: Record<number, DistributionHistory>;
  // Llegeix l'historial i substitueix l'anterior. Mai llança: l'error queda a l'historial.
  fetchHistory: (opportunityId: number) => Promise<void>;
  // Després d'un repartiment, torna a llegir l'historial si la seva targeta es mostra.
  refreshHistory: (opportunityId: number) => void;
  // En desaparèixer la targeta: esborra les dades i descarta la consulta en curs.
  discardHistory: (opportunityId: number) => void;
}

// Última consulta de cada oportunitat: una resposta anterior a un repartiment no pot tapar la nova.
const latestRequest = new Map<number, number>();
let requestCount = 0;

export const useDistributionHistoryStore = create<DistributionHistoryState>((set, get) => {
  const setHistory = (opportunityId: number, history: DistributionHistory) =>
    set((state) => ({ histories: { ...state.histories, [opportunityId]: history } }));

  return {
    histories: {},

    fetchHistory: async (opportunityId) => {
      const request = ++requestCount;
      latestRequest.set(opportunityId, request);
      const session = getSessionRevision();
      const isCurrent = () => latestRequest.get(opportunityId) === request && session === getSessionRevision();
      // Mentre es torna a llegir no es mostra el total anterior, que pot no ser vigent.
      setHistory(opportunityId, { status: "loading", details: "", distributions: [] });
      try {
        // El client no avisa SessionManager d'un 401: el d'una sessió anterior tancaria la nova.
        const data = await fintechGet<unknown>(`/me/opportunities/${opportunityId}/distributions`, {
          signal: AbortSignal.timeout(5000),
          skipSessionRedirect: true,
        });
        if (!isCurrent()) return;
        const distributions = parseHistory(data);
        if (!distributions) throw new Error("Respuesta de repartos no válida");
        setHistory(opportunityId, { status: "success", details: "", distributions });
      } catch (error: unknown) {
        if (!isCurrent()) return;
        const expired = error instanceof ApiError && error.status === 401;
        setHistory(opportunityId, {
          status: "error",
          details: expired ? "" : DISTRIBUTION_HISTORY_ERROR,
          distributions: [],
        });
        if (expired) notifySessionExpired();
      }
    },

    refreshHistory: (opportunityId) => {
      if (get().histories[opportunityId]) void get().fetchHistory(opportunityId);
    },

    discardHistory: (opportunityId) => {
      latestRequest.delete(opportunityId);
      set((state) => {
        const histories = { ...state.histories };
        delete histories[opportunityId];
        return { histories };
      });
    },
  };
});
