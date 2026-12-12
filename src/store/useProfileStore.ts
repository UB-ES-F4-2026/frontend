import { create } from "zustand";
import { ApiError, fintechGet, type RequestStatus } from "../service/api";

// Entitat promotora del compte (backend: PromotingEntityProfileRead). Només la raó social és
// obligatòria: l'any de fundació i la ubicació poden no estar informats.
export interface PromotingEntityProfile {
  legal_name: string;
  founding_year: number | null;
  location: string | null;
}

// Dades del compte en ús que mostra «Mis datos» (backend: UserMeRead, a GET /api/auth/me).
// Els comptes antics poden no tenir nom, cognoms o telèfon.
export interface UserProfile {
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  // null: el compte no té entitat promotora.
  entity: PromotingEntityProfile | null;
}

export const PROFILE_ERROR = "No se han podido cargar tus datos.";

interface ProfileState {
  status: "idle" | RequestStatus;
  // "" amb la sessió caducada: SessionManager ja porta al login.
  details: string;
  profile: UserProfile | null;
  // Mai llança: retorna les dades o null si falla.
  fetchProfile: () => Promise<UserProfile | null>;
  // En sortir de la pàgina o canviar de compte: descarta les dades i la consulta en curs.
  reset: () => void;
}

// Un text buit o només amb espais és una dada no informada.
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const parseEntity = (data: unknown): PromotingEntityProfile | null => {
  if (typeof data !== "object" || data === null) return null;
  const { legal_name, founding_year, location } = data as Record<string, unknown>;
  const legalName = text(legal_name);
  if (!legalName) return null;
  return {
    legal_name: legalName,
    founding_year: typeof founding_year === "number" && Number.isInteger(founding_year) ? founding_year : null,
    location: text(location),
  };
};

// Sense correu la resposta no és d'un compte: és un error, no un compte buit.
const parseProfile = (data: unknown): UserProfile | null => {
  if (typeof data !== "object" || data === null) return null;
  const { email, first_name, last_name, phone, entity } = data as Record<string, unknown>;
  const validEmail = text(email);
  if (!validEmail) return null;
  return {
    email: validEmail,
    first_name: text(first_name),
    last_name: text(last_name),
    phone: text(phone),
    entity: parseEntity(entity),
  };
};

// Cada consulta té una revisió: la resposta d'una consulta o d'un compte anterior es descarta.
let requestRevision = 0;
let controller: AbortController | null = null;

export const useProfileStore = create<ProfileState>((set, get) => ({
  status: "idle",
  details: "",
  profile: null,

  fetchProfile: async () => {
    // Evita peticions duplicades mentre n'hi ha una en curs (p. ex. doble clic a «Reintentar»).
    if (get().status === "loading") return null;
    const revision = ++requestRevision;
    controller = new AbortController();
    set({ status: "loading", details: "", profile: null });

    try {
      const data = await fintechGet<unknown>("/auth/me", { signal: controller.signal });
      if (revision !== requestRevision) return null;
      const profile = parseProfile(data);
      if (!profile) throw new Error("Respuesta de datos de la cuenta no válida");
      set({ status: "success", details: "", profile });
      return profile;
    } catch (error: unknown) {
      if (revision === requestRevision) {
        const details = error instanceof ApiError && error.status === 401 ? "" : PROFILE_ERROR;
        set({ status: "error", details, profile: null });
      }
      return null;
    }
  },

  reset: () => {
    requestRevision++;
    controller?.abort();
    controller = null;
    set({ status: "idle", details: "", profile: null });
  },
}));
