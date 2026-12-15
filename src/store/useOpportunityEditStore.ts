import { getSessionRevision } from "./useAuthStore";
import { create } from "zustand";
import { ApiError, SESSION_EXPIRED, fintechGet, fintechPatch, fintechPost, type RequestStatus } from "../service/api";
import { INSUFFICIENT_FUNDS_MESSAGE } from "../pages/opportunities/dialogs/contributionAmount";
import {
  CREATE_OPPORTUNITY_ERRORS,
  type BusinessPhase,
  type BusinessSector,
  type FundingStatus,
  type OpportunityCreateMetadata,
  type OpportunityType,
  type RealEstateAssetType,
  type RealEstateIntendedUse,
  type RealEstatePurpose,
} from "./useOpportunityStore";

// Gestió d'una oportunitat pròpia (US06.2): dades actuals per omplir el formulari, desament i cancel·lació.

// Dades de l'immoble tal com les desa el backend. Els decimals arriben com a text.
export interface EditableRealEstate {
  purpose: RealEstatePurpose;
  intended_use: RealEstateIntendedUse;
  asset_type: RealEstateAssetType;
  surface_m2: string | number;
  planned_housing_units: number | null;
  estimated_works_end: string | null;
  estimated_rental_start: string | null;
  public_latitude: string | number | null;
  public_longitude: string | number | null;
}

export interface EditableBusiness {
  sector: BusinessSector;
  phase: BusinessPhase;
  pre_investment_valuation_cents: number;
}

export interface EditableImage {
  id: number;
  url: string;
  position: number;
}

// Resposta de GET /api/me/opportunities/{id} i de PATCH /api/opportunities/{id}
// (backend: PromoterOpportunityEditRead).
export interface EditableOpportunity {
  id: number;
  type: OpportunityType;
  funding_status: FundingStatus;
  title: string;
  description: string;
  location: { municipality: string; province: string; country: string };
  target_amount_cents: number;
  committed_cents: number;
  // null en oportunitats antigues, anteriors a l'aportació mínima.
  minimum_contribution_cents: number | null;
  deadline: string;
  // Aportació inicial vigent de l'entitat; null si no en té.
  initial_contribution_cents: number | null;
  real_estate: EditableRealEstate | null;
  business: EditableBusiness | null;
  images: EditableImage[];
  date_published: string | null;
  // Si encara es pot editar: pendent de revisió o en finançament i sense aportacions d'altres comptes.
  can_manage: boolean;
}

// Cos `metadata` de PATCH /api/opportunities/{id} (backend: OpportunityUpdate). Només hi van els
// camps que canvien; el tipus no es pot canviar. `image_ids` són les imatges desades que es
// conserven, en ordre; les noves van a part, al mateix formulari multipart.
export type OpportunityUpdate = Partial<Omit<OpportunityCreateMetadata, "type">> & {
  image_ids?: number[];
};

export const EDIT_LOAD_ERROR = "No se ha podido cargar la oportunidad.";
// El backend respon 404 tant si no existeix com si és d'una altra entitat.
export const EDIT_NOT_FOUND = "Esta oportunidad no existe o no está disponible.";
// Sense entitat promotora: la pàgina mostra el mateix avís que «Mis oportunidades».
export const EDIT_FORBIDDEN = "forbidden";

export const EDIT_ERRORS = {
  not_manageable: "Esta oportunidad ya no se puede modificar o cancelar.",
  save: "No se han podido guardar los cambios. Inténtalo de nuevo.",
  cancel: "No se ha podido cancelar la oportunidad. Inténtalo de nuevo.",
  forbidden: "Necesitas una entidad promotora para editar oportunidades.",
  insufficient_funds: INSUFFICIENT_FUNDS_MESSAGE,
  invalid_image: CREATE_OPPORTUNITY_ERRORS.invalid_image,
  target_below_committed: "El objetivo de financiación no puede ser inferior al capital ya comprometido.",
} as const;

// Textos `detail` del backend (app/core/media.py i app/core/opportunity_editing.py).
const IMAGE_ERRORS = new Set([
  "Image exceeds the maximum size",
  "Unsupported image format",
  "Image content type does not match its content",
]);
const TARGET_BELOW_COMMITTED = "Target amount cannot be below the committed capital";

type Fields = Record<string, unknown>;

const isRecord = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
const isText = (value: unknown): value is string => typeof value === "string";
const isCents = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

const parseImage = (data: unknown): EditableImage | null => {
  if (!isRecord(data) || !isId(data.id) || !isText(data.url) || !Number.isInteger(data.position)) return null;
  return { id: data.id, url: data.url, position: data.position as number };
};

// Comprova els camps amb què s'omple el formulari; null si la resposta no és de l'oportunitat `id`.
// Les dades pròpies del tipus es fan servir tal com arriben: el backend ja les ha validat en desar-les.
const parseEditable = (data: unknown, id: number): EditableOpportunity | null => {
  if (!isRecord(data) || data.id !== id || (data.type !== "real_estate" && data.type !== "equity")) return null;
  const { title, description, location, deadline, can_manage } = data;
  if (!isText(title) || !isText(description) || !isText(deadline) || typeof can_manage !== "boolean") return null;
  if (!isRecord(location) || !isText(location.municipality) || !isText(location.province) || !isText(location.country)) {
    return null;
  }
  if (!isCents(data.target_amount_cents) || !isCents(data.committed_cents)) return null;
  const minimum = data.minimum_contribution_cents ?? null;
  const initial = data.initial_contribution_cents ?? null;
  if ((minimum !== null && !isCents(minimum)) || (initial !== null && !isCents(initial))) return null;
  const specific = data.type === "real_estate" ? data.real_estate : data.business;
  if (!isRecord(specific) || !Array.isArray(data.images)) return null;
  const images = data.images.map(parseImage);
  if (!images.every((image) => image !== null)) return null;
  return {
    id,
    type: data.type,
    funding_status: data.funding_status as FundingStatus,
    title,
    description,
    location: { municipality: location.municipality, province: location.province, country: location.country },
    target_amount_cents: data.target_amount_cents,
    committed_cents: data.committed_cents,
    minimum_contribution_cents: minimum,
    deadline,
    initial_contribution_cents: initial,
    real_estate: data.type === "real_estate" ? (specific as unknown as EditableRealEstate) : null,
    business: data.type === "equity" ? (specific as unknown as EditableBusiness) : null,
    images: [...images].sort((a, b) => a.position - b.position),
    date_published: isText(data.date_published) ? data.date_published : null,
    can_manage,
  };
};

const toLoadError = (error: unknown) => {
  if (!(error instanceof ApiError)) return EDIT_LOAD_ERROR;
  // SessionManager ja porta al login: la pàgina no mostra res.
  if (error.status === 401) return "";
  return error.status === 403 ? EDIT_FORBIDDEN : EDIT_LOAD_ERROR;
};

const toSaveError = (error: unknown): string => {
  if (!(error instanceof ApiError)) return EDIT_ERRORS.save;
  switch (error.status) {
    case 401:
      return "";
    case 403:
      return EDIT_ERRORS.forbidden;
    // 404: ja no és de l'entitat o no existeix; 409: ja té aportacions d'altres comptes o ha deixat
    // de ser gestionable. En cap dels dos casos s'ha modificat res.
    case 404:
      return EDIT_ERRORS.not_manageable;
    case 409:
      return error.message === "Insufficient available balance"
        ? EDIT_ERRORS.insufficient_funds
        : EDIT_ERRORS.not_manageable;
    case 422:
      if (IMAGE_ERRORS.has(error.message)) return EDIT_ERRORS.invalid_image;
      if (error.message === TARGET_BELOW_COMMITTED) return EDIT_ERRORS.target_below_committed;
      return EDIT_ERRORS.save;
    default:
      return EDIT_ERRORS.save;
  }
};

const toCancelError = (error: unknown): string => {
  if (!(error instanceof ApiError)) return EDIT_ERRORS.cancel;
  // SessionManager ja porta al login: el diàleg no mostra res.
  if (error.status === 401) return "";
  // 404: ja no és de l'entitat o no existeix; 409: té aportacions d'altres comptes, ja està
  // cancel·lada o ha deixat de ser gestionable. El backend no ha canviat res.
  if (error.status === 404 || error.status === 409) return EDIT_ERRORS.not_manageable;
  return EDIT_ERRORS.cancel;
};

interface OpportunityEditState {
  status: "idle" | RequestStatus | "not_found";
  // Missatge per a l'usuari; EDIT_FORBIDDEN sense entitat promotora.
  details: string;
  opportunity: EditableOpportunity | null;
  saveStatus: "idle" | RequestStatus;
  saveDetails: string;
  fetchOpportunity: (id: number) => Promise<EditableOpportunity | null>;
  // true si els canvis s'han desat.
  saveOpportunity: (id: number, update: OpportunityUpdate, images: File[]) => Promise<boolean>;
  resetSave: () => void;
  cancelStatus: "idle" | RequestStatus;
  cancelDetails: string;
  // Cancel·la l'oportunitat i retorna a l'entitat els seus imports. true si s'ha cancel·lat.
  cancelOpportunity: (id: number) => Promise<boolean>;
  resetCancel: () => void;
  reset: () => void;
}

// Només compta l'última consulta; reset() descarta la que encara no ha acabat.
let loadRevision = 0;
let saveRevision = 0;
let cancelRevision = 0;
let loadController: AbortController | null = null;
let loadingId: number | null = null;

export const useOpportunityEditStore = create<OpportunityEditState>((set, get) => ({
  status: "idle",
  details: "",
  opportunity: null,
  saveStatus: "idle",
  saveDetails: "",
  cancelStatus: "idle",
  cancelDetails: "",

  fetchOpportunity: async (id) => {
    if (get().status === "loading" && loadingId === id) return null;
    const revision = ++loadRevision;
    loadController?.abort();
    loadController = new AbortController();
    loadingId = id;
    set({ status: "loading", details: "", opportunity: null });
    try {
      const data = await fintechGet<unknown>(`/me/opportunities/${id}`, { signal: loadController.signal });
      if (revision !== loadRevision) return null;
      const opportunity = parseEditable(data, id);
      if (!opportunity) throw new Error("Respuesta de la oportunidad no válida");
      set({ status: "success", details: "", opportunity });
      return opportunity;
    } catch (error: unknown) {
      if (revision === loadRevision) {
        if (error instanceof ApiError && error.status === 404) {
          set({ status: "not_found", details: EDIT_NOT_FOUND, opportunity: null });
        } else {
          set({ status: "error", details: toLoadError(error), opportunity: null });
        }
      }
      return null;
    }
  },

  saveOpportunity: async (id, update, images) => {
    // Evita desar dues vegades amb un doble clic a «Guardar cambios».
    if (get().saveStatus === "loading") return false;
    const revision = ++saveRevision;
    const session = getSessionRevision();
    const isCurrent = () => revision === saveRevision && session === getSessionRevision();
    set({ saveStatus: "loading", saveDetails: "" });
    const body = new FormData();
    body.append("metadata", JSON.stringify(update));
    // L'ordre es conserva: el backend les afegeix al final de la galeria.
    images.forEach((image) => body.append("images", image));
    try {
      const data = await fintechPatch<unknown>(`/opportunities/${id}`, body, { skipSessionRedirect: true });
      if (!isCurrent()) return false;
      // Els canvis ja s'han desat encara que la resposta no tingui la forma esperada.
      set((state) => ({ saveStatus: "success", saveDetails: "", opportunity: parseEditable(data, id) ?? state.opportunity }));
      return true;
    } catch (error: unknown) {
      if (!isCurrent()) return false;
      set({ saveStatus: "error", saveDetails: toSaveError(error) });
      if (error instanceof ApiError && error.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED));
      return false;
    }
  },

  resetSave: () => { saveRevision++; set({ saveStatus: "idle", saveDetails: "" }); },

  cancelOpportunity: async (id) => {
    // Evita cancel·lar dues vegades amb un doble clic a «Confirmar cancelación».
    if (get().cancelStatus === "loading") return false;
    const revision = ++cancelRevision;
    const session = getSessionRevision();
    // Una resposta d'una altra sessió no compta; si ningú no ha reiniciat l'estat, deixa de carregar
    // perquè un intent posterior no quedi bloquejat.
    const isCurrent = () => {
      if (revision === cancelRevision && session === getSessionRevision()) return true;
      if (revision === cancelRevision) set({ cancelStatus: "idle", cancelDetails: "" });
      return false;
    };
    set({ cancelStatus: "loading", cancelDetails: "" });
    try {
      // Com en desar: el 401 es notifica després d'actualitzar l'estat, perquè tancar la sessió
      // abans faria descartar aquesta mateixa resposta i el diàleg es quedaria carregant.
      await fintechPost<unknown>(`/opportunities/${id}/cancel`, undefined, { skipSessionRedirect: true });
      if (!isCurrent()) return false;
      set({ cancelStatus: "success", cancelDetails: "" });
      return true;
    } catch (error: unknown) {
      if (!isCurrent()) return false;
      set({ cancelStatus: "error", cancelDetails: toCancelError(error) });
      if (error instanceof ApiError && error.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED));
      return false;
    }
  },

  resetCancel: () => { cancelRevision++; set({ cancelStatus: "idle", cancelDetails: "" }); },

  // En sortir de l'edició o canviar de compte, les dades anteriors deixen d'existir.
  reset: () => {
    loadRevision++;
    saveRevision++;
    cancelRevision++;
    loadController?.abort();
    loadController = null;
    loadingId = null;
    set({
      status: "idle", details: "", opportunity: null,
      saveStatus: "idle", saveDetails: "", cancelStatus: "idle", cancelDetails: "",
    });
  },
}));
