import { create } from "zustand";
import { fintechDel, fintechGet, fintechPost, fintechPut, notifySessionExpired, ApiError, RequestStatus } from "../service/api";
import {
  commitmentNoun,
  insufficientFundsMessage,
  INSUFFICIENT_FUNDS_MESSAGE,
  INVALID_AMOUNT_MESSAGE,
  type CommitmentNoun,
} from "../pages/opportunities/dialogs/contributionAmount";
import {
  REQUIRED_FIELD,
  type AnnouncementDraft,
  type AnnouncementErrors,
} from "../pages/my-opportunities/announcementForm";
import { getSessionRevision, useAuthStore } from "./useAuthStore";
import { useWalletStore } from "./useWalletStore";

export type OpportunityType = "real_estate" | "equity";

export interface Opportunity {
  id: number;
  user_id: number | null;
  type: OpportunityType;
  title: string;
  description: string;
  location: string;
  cover_image_url: string | null;
  target_amount_cents: number;
  committed_cents: number;
  deadline: string;
  date_published: string | null;
  date_closed: string | null;
  created_at: string;
  updated_at: string;
  // Si l'usuari amb sessió l'ha guardada (US02.4). El backend l'envia sempre; sense sessió és false.
  saved?: boolean;
  // Estat vigent calculat pel backend: a «Oportunidades guardadas» n'hi pot haver que ja no estan en finançament.
  funding_status?: FundingStatus;
}

export interface OpportunityImage {
  url: string;
  alt?: string | null;
  id?: number;
  content_type?: string;
  position?: number;
}

export interface Promoter {
  user_id: number;
  legal_name: string;
  image_url: string | null;
  published_projects_count: number;
  experience_years: number;
  location: string;
}

export type RealEstatePurpose = "acquisition" | "construction" | "renovation" | "acquisition_and_renovation";

export type RealEstateIntendedUse = "rental" | "sale" | "own_use";

export type RealEstateAssetType = "residential" | "commercial" | "industrial" | "land" | "mixed";
export interface RealEstate {
  purpose: RealEstatePurpose;
  intended_use: RealEstateIntendedUse;
  asset_type: RealEstateAssetType;
  // Decimal del backend: arriba com a text («950.50»).
  surface_m2: number | string;
  // Només en residencial i mixt; null en la resta de tipus.
  planned_housing_units: number | null;
  estimated_works_end: string | null;
  estimated_rental_start: string | null;
  public_latitude: number | null;
  public_longitude: number | null;
  images: string[] | null;
}

export interface RealEstateOpportunityGetResponse extends Opportunity {
  images?: OpportunityImage[];
  // Estat editorial: només les publicades es poden guardar.
  status?: string;
  // null: l'oportunitat no té aportació mínima (backend: OpportunityDetailRead).
  minimum_contribution_cents: number | null;
  promoter: Promoter;
  real_estate: RealEstate;
  server_time: string;
}

// Valors dels enums del backend (app/models/business_opportunity.py).
export type BusinessSector =
  | "technology" | "industry" | "food_and_beverage" | "commerce"
  | "health" | "energy" | "tourism_and_leisure" | "other_services";

export type BusinessPhase = "idea" | "launch" | "growth" | "consolidated";

export interface Business {
  sector: BusinessSector;
  phase: BusinessPhase;
  pre_investment_valuation_cents: number;
  // Percentatge ja multiplicat per 100. El backend l'envia com a Decimal: arriba com a text.
  equity_offered: number | string;
}

// Resposta de GET /api/opportunities/{id} per a una oportunitat empresarial
// (backend: BusinessOpportunityDetailRead). La galeria arriba a la clau arrel images.
export interface BusinessOpportunityGetResponse {
  images?: OpportunityImage[];
  id: number;
  type: OpportunityType;
  status: string;
  // Si l'usuari amb sessió l'ha guardada (US02.4).
  saved?: boolean;
  title: string;
  description: string;
  location: string;
  cover_image_url: string | null;
  target_amount_cents: number;
  committed_cents: number;
  minimum_contribution_cents: number | null;
  date_published: string;
  deadline: string;
  promoter: Promoter;
  business: Business;
  server_time: string;
}

// Resposta de POST /api/opportunities/{id}/commitments (backend: CommitmentResultRead).
export interface CommitmentResult {
  commitment: {
    id: number;
    opportunity_id: number;
    amount_cents: number;
    created_at: string;
    // Percentatge de l'empresa; només en les empresarials. És un Decimal: arriba com a text.
    estimated_equity?: string | number | null;
  };
  opportunity: { id: number; target_amount_cents: number; committed_cents: number };
  wallet: unknown;
}

// Què ha passat en confirmar, perquè el diàleg sàpiga quines accions oferir.
export type CommitmentErrorKind =
  | "session_expired"
  | "not_available"
  | "below_minimum"
  | "invalid_amount"
  | "insufficient_funds"
  | "not_accepted"
  | "unexpected";

// Contracte del backend (US03.1 i US03.1.2). Els dos 409 i els dos 422 només es distingeixen
// pel `detail`. Els textos parlen d'«aportación» o d'«inversión» segons el tipus d'oportunitat.
export const commitmentErrors = (noun: CommitmentNoun): Record<CommitmentErrorKind, string> => ({
  // SessionManager ja porta al login: el diàleg no mostra res.
  session_expired: "",
  not_available: "Esta oportunidad ya no está disponible.",
  // El mínim ha canviat al backend; el diàleg només coneix l'anterior, per això no es mostra la xifra.
  below_minimum: "El importe es inferior a la aportación mínima.",
  invalid_amount: INVALID_AMOUNT_MESSAGE,
  insufficient_funds: insufficientFundsMessage(noun),
  not_accepted: `Esta oportunidad ya no admite esta ${noun}.`,
  unexpected: `No se ha podido comprometer la ${noun}. Inténtalo de nuevo.`,
});

export const COMMITMENT_ERRORS = commitmentErrors("aportación");

export interface CommitmentOutcome {
  amount_cents: number;
  // Saldo disponible després de l'aportació; null si la resposta no el porta en un format vàlid.
  available_cents: number | null;
  // Participació estimada (%) d'una inversió empresarial; null en les immobiliàries o si la
  // resposta no la porta en un format vàlid.
  estimated_equity: number | null;
}

const toCommitmentError = (error: unknown): CommitmentErrorKind => {
  if (!(error instanceof ApiError)) return "unexpected";
  switch (error.status) {
    case 401:
      return "session_expired";
    case 404:
      return "not_available";
    case 409:
      // «Insufficient funds»: el saldo ha canviat des de la validació del diàleg. Qualsevol altre
      // 409: ja no està en finançament o no li queda prou capital pendent.
      return error.message === "Insufficient funds" ? "insufficient_funds" : "not_accepted";
    case 422:
      // Text: el mínim ha canviat. Llista d'errors de FastAPI: l'import no té un format vàlid.
      return error.message === "Amount below the minimum contribution" ? "below_minimum" : "invalid_amount";
    default:
      return "unexpected";
  }
};

// Dades de l'immoble en crear l'oportunitat (backend: RealEstateOpportunityCreate). Els decimals
// van com a text perquè el backend els llegeix com a Decimal sense passar per coma flotant.
export interface RealEstateCreate {
  purpose: RealEstatePurpose;
  intended_use: RealEstateIntendedUse;
  asset_type: RealEstateAssetType;
  surface_m2: string;
  planned_housing_units: number | null;
  estimated_works_end: string | null;
  estimated_rental_start: string | null;
  public_latitude: number | null;
  public_longitude: number | null;
}

// Dades de l'empresa en crear l'oportunitat (backend: BusinessOpportunityCreate). La participació
// oferta no s'envia: el backend la calcula a partir de l'objectiu i la valoració.
export interface BusinessCreate {
  sector: BusinessSector;
  phase: BusinessPhase;
  pre_investment_valuation_cents: number;
}

// Cos `metadata` de POST /api/opportunities (backend: OpportunityCreate). Les imatges van a part,
// al mateix formulari multipart.
export interface OpportunityCreateMetadata {
  type: OpportunityType;
  title: string;
  description: string;
  location: { municipality: string; province: string; country: string };
  target_amount_cents: number;
  minimum_contribution_cents: number;
  // ISO amb zona horària: el backend rebutja les dates sense zona.
  deadline: string;
  initial_contribution_cents: number | null;
  // Dades pròpies de cada tipus: les del pas Inmueble o les del pas Empresa.
  real_estate?: RealEstateCreate;
  business?: BusinessCreate;
}

export const CREATE_OPPORTUNITY_ERRORS = {
  forbidden: "Necesitas una entidad promotora para crear oportunidades.",
  insufficient_funds: INSUFFICIENT_FUNDS_MESSAGE,
  not_reserved: "No se ha podido reservar tu aportación inicial. Inténtalo de nuevo.",
  invalid_image: "Alguna imagen no es válida. Usa imágenes JPG, PNG o WebP de hasta 5 MB.",
  invalid_data: "Algún dato de la oportunidad no es válido. Revísalo y vuelve a enviarla.",
  unexpected: "No se ha podido enviar la oportunidad. Inténtalo de nuevo.",
} as const;

// Textos `detail` del backend (app/core/media.py) quan una imatge no és vàlida.
const IMAGE_ERRORS = new Set([
  "At least one image is required",
  "Image exceeds the maximum size",
  "Unsupported image format",
  "Image content type does not match its content",
]);

const toCreateOpportunityError = (error: unknown): string => {
  if (!(error instanceof ApiError)) return CREATE_OPPORTUNITY_ERRORS.unexpected;
  switch (error.status) {
    case 401:
      // SessionManager ja porta al login: el formulari no mostra res.
      return "";
    case 403:
      return CREATE_OPPORTUNITY_ERRORS.forbidden;
    case 409:
      // El saldo pot haver canviat des que es va validar el pas «Financiación».
      return error.message === "Insufficient available balance"
        ? CREATE_OPPORTUNITY_ERRORS.insufficient_funds
        : CREATE_OPPORTUNITY_ERRORS.not_reserved;
    case 422:
      return IMAGE_ERRORS.has(error.message)
        ? CREATE_OPPORTUNITY_ERRORS.invalid_image
        : CREATE_OPPORTUNITY_ERRORS.invalid_data;
    default:
      return CREATE_OPPORTUNITY_ERRORS.unexpected;
  }
};

const isCents = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const parsePercent = (value: unknown): number | null => {
  if ((typeof value !== "number" && typeof value !== "string") || value === "") return null;
  const percent = Number(value);
  return Number.isFinite(percent) && percent >= 0 ? percent : null;
};

const toErrorMessage = (error: unknown) => {
    if (error instanceof ApiError) return `${error.message} (HTTP ${error.status})`;
    if (error instanceof Error) return error.message;
    return "Se ha producido un error desconocido.";
};

// Estat de finançament calculat pel backend en el moment de la consulta (app/core/funding.py).
export type FundingStatus = "pending_review" | "rejected" | "closed" | "funded" | "expired" | "in_funding";

// Una oportunitat de l'entitat promotora a «Mis oportunidades» (backend: PromoterOpportunityRead).
export interface PromoterOpportunity {
  id: number;
  title: string;
  type: OpportunityType;
  funding_status: FundingStatus;
  target_amount_cents: number;
  committed_cents: number;
  // Quants usuaris diferents hi han invertit; el backend mai diu qui són.
  investors_count: number;
  deadline: string;
  // null mentre està pendent de revisió: llavors es mostra `created_at`.
  date_published: string | null;
  created_at: string;
  // Les pendents de revisió encara no tenen detall públic.
  is_public: boolean;
  // Si admet novetats (US06.3): publicada i no tancada, tingui inversors o no.
  can_publish_announcements: boolean;

  // Si l'entitat encara la pot editar (US06.2): pendent de revisió o en finançament i sense
  // aportacions vigents d'altres comptes. Les aportacions de la mateixa entitat no ho impedeixen.
  can_manage: boolean;
  // Data en què un moderador va confirmar l'adquisició (US07.2); null fins aleshores.
  acquisition_completed_at: string | null;
  // Si l'entitat hi pot repartir fons (US08.1): amb l'adquisició completada.
  can_distribute: boolean;
}

export interface PromoterOpportunitiesSummary {
  // Només les publicades: les pendents de revisió no hi compten.
  committed_cents: number;
  // El mateix recompte que «Proyectos publicados» al perfil de l'entitat.
  published_count: number;
  in_funding_count: number;
  pending_review_count: number;
}

// Resposta de GET /api/me/opportunities, amb la llista de la més recent a la més antiga.
export interface PromoterOpportunities {
  summary: PromoterOpportunitiesSummary;
  opportunities: PromoterOpportunity[];
}

interface PromotingEntityListItem {
  user_id: number;
  legal_name: string;
}

// Resposta 201 de POST /api/opportunities/{id}/announcements (backend: AnnouncementRead).
export interface AnnouncementRead {
  id: number;
  opportunity_id: number;
  title: string;
  message: string;
  published_at: string;
}

export const PUBLISH_ANNOUNCEMENT_ERROR = "No se ha podido publicar la novedad. Inténtalo de nuevo.";

// El cos d'un 422 és `{ detail: [...] }`, i cada error indica a `loc` quin camp ha rebutjat el
// backend: ["body", "title"] o ["body", "message"].
const announcementFieldErrors = (body: unknown): AnnouncementErrors => {
  const errors: AnnouncementErrors = {};
  const details = typeof body === "object" && body !== null && "detail" in body ? body.detail : null;
  if (!Array.isArray(details)) return errors;
  for (const detail of details) {
    if (typeof detail !== "object" || detail === null || !Array.isArray(detail.loc)) continue;
    const [source, field]: unknown[] = detail.loc;
    if (source === "body" && (field === "title" || field === "message")) errors[field] = REQUIRED_FIELD;
  }
  return errors;
};

export const MY_OPPORTUNITIES_ERROR = "No se han podido cargar tus oportunidades.";

// Descarta respuestas de peticiones de detalle que ya han sido sustituidas por otra.
let latestDetailRequest = 0;
// El mateix per a «Mis oportunidades»: només compta l'última consulta, i resetMyOpportunities()
// descarta la que encara no ha acabat.
let latestMineRequest = 0;
// I per a «Publicar novedad»: una resposta que arriba després de tancar el formulari es descarta.
let publishRevision = 0;

// Llegeix el detall `id` sense passar per «loading». Retorna null si falla o si mentrestant
// s'ha començat a carregar un altre detall.
const readDetailSilently = async <T extends { id: number }>(id: number): Promise<T | null> => {
  const requestId = latestDetailRequest;
  try {
    const data = await fintechGet<T>(`/opportunities/${id}`, { signal: AbortSignal.timeout(5000) });
    return requestId === latestDetailRequest && data?.id === id ? data : null;
  } catch {
    return null;
  }
};

export const SAVED_OPPORTUNITIES_ERROR = "No se han podido cargar tus oportunidades guardadas.";

// Només compta l'última consulta d'«Oportunidades guardadas» (cerques i filtres seguits).
let latestSavedRequest = 0;

// Cada lectura conserva només els canvis de marcador confirmats mentre espera la resposta.
type MergeBookmark = <T extends { id: number }>(item: T) => T;
const pendingBookmarkReads = new Set<Map<number, boolean>>();

async function withBookmarkChanges(read: (mergeBookmark: MergeBookmark) => Promise<void>) {
  const changes = new Map<number, boolean>();
  pendingBookmarkReads.add(changes);
  try {
    await read((item) => {
      const saved = changes.get(item.id);
      return saved === undefined ? item : { ...item, saved };
    });
  } finally {
    pendingBookmarkReads.delete(changes);
  }
}

// Missatges del marcador «Guardar» (US02.4).
export const SAVE_ERRORS = {
  not_available: "Esta oportunidad ya no se puede guardar.",
  save: "No se ha podido guardar la oportunidad. Inténtalo de nuevo.",
  remove: "No se ha podido quitar la oportunidad de guardadas. Inténtalo de nuevo.",
} as const;

interface OpportunityState {
  status: RequestStatus;
  details: string;
  opportunities: Opportunity[];
  // `type` null (o absent): totes les oportunitats, sense filtrar per tipus d'actiu.
  fetchOpportunities: (term?: string | null, type?: OpportunityType | null) => Promise<void>;
  // «Oportunidades guardadas» (US02.4): llista a part perquè no substitueixi la del catàleg.
  savedStatus: RequestStatus;
  savedDetails: string;
  savedOpportunities: Opportunity[];
  fetchSavedOpportunities: (term?: string | null, type?: OpportunityType | null) => Promise<void>;
  detailStatus: RequestStatus;
  detailId: number | null;
  detailDetails: string;
  realEstateOpportunity: RealEstateOpportunityGetResponse | null;
  fetchRealEstateOpportunity: (id: number) => Promise<void>;
  // Torna a llegir el detall que ja es mostra sense passar per «loading» (no desmunta la pàgina).
  refreshRealEstateOpportunity: (id: number) => Promise<void>;
  // Detall empresarial: comparteix detailStatus, detailId i detailDetails amb l'immobiliari.
  businessOpportunity: BusinessOpportunityGetResponse | null;
  fetchBusinessOpportunity: (id: number) => Promise<void>;
  refreshBusinessOpportunity: (id: number) => Promise<void>;
  commitStatus: "idle" | RequestStatus;
  commitError: CommitmentErrorKind | null;
  commitDetails: string;
  // Compromet `amountCents` del saldo disponible en l'oportunitat: una aportació immobiliària o una
  // inversió empresarial, segons `type`. Mai llança: retorna null si falla.
  commitContribution: (
    opportunityId: number,
    amountCents: number,
    type?: OpportunityType,
  ) => Promise<CommitmentOutcome | null>;
  resetCommitment: () => void;
  myOpportunitiesStatus: "idle" | RequestStatus;
  // Missatge d'error; "forbidden" si el compte no té entitat promotora (403) i "" amb la sessió caducada.
  myOpportunitiesError: string;
  myOpportunities: PromoterOpportunities | null;
  // Raó social de l'entitat, per al subtítol; null si no s'ha pogut consultar.
  promoterName: string | null;
  fetchMyOpportunities: (userId: number) => Promise<void>;
  // En sortir de «Mis oportunidades» o canviar de compte: descarta les dades i la consulta en curs.
  resetMyOpportunities: () => void;
  // Oportunitats amb una petició del marcador en curs: el botó es desactiva fins que acaba.
  savingIds: number[];
  // Error de l'última acció del marcador sobre una oportunitat (mai amb la sessió caducada).
  saveError: { id: number; message: string } | null;
  // Guarda (saved = true) o treu (false) l'oportunitat. Mai llança: retorna si ha anat bé.
  toggleSaved: (id: number, saved: boolean) => Promise<boolean>;
  createStatus: "idle" | RequestStatus;
  createDetails: string;
  // Crea l'oportunitat pendent de revisió. Mai llança: retorna null si falla.
  createOpportunity: (metadata: OpportunityCreateMetadata, images: File[]) => Promise<Opportunity | null>;
  resetCreation: () => void;
  publishStatus: "idle" | RequestStatus;
  // Missatge general d'error; "" amb la sessió caducada o si el 422 s'ha pogut assignar als camps.
  publishDetails: string;
  publishFieldErrors: AnnouncementErrors;
  // Publica una novetat de l'oportunitat. Mai llança: retorna null si falla.
  publishAnnouncement: (opportunityId: number, draft: AnnouncementDraft) => Promise<AnnouncementRead | null>;
  resetPublication: () => void;
}

export const useOpportunityStore = create<OpportunityState>((set, get) => ({
    status: "loading",
    details: "",
    opportunities: [],
    searchedOpportunities: [],
    fetchOpportunities: (term?: string | null, type?: OpportunityType | null) => withBookmarkChanges(async (mergeBookmark) => {
        set({ status: "loading", details: "" });
        try {
            // buildUrl omet els paràmetres null o undefined: sense tipus no s'envia `type`.
            const data = await fintechGet<Opportunity[]>("/opportunities", {
                params: {
                    name: term,
                    type,
                },
                signal: AbortSignal.timeout(5000)
            });
            set({ status: "success", details: "", opportunities: data.map(mergeBookmark) });
        } catch (error : unknown) {
            set({ status: "error", details: toErrorMessage(error), opportunities: [] });
        }
    }),
    savedStatus: "loading",
    savedDetails: "",
    savedOpportunities: [],
    fetchSavedOpportunities: async (term?: string | null, type?: OpportunityType | null) => {
        const requestId = ++latestSavedRequest;
        set({ savedStatus: "loading", savedDetails: "" });
        try {
            // Mateixos criteris de cerca i filtre que el catàleg (EP02.3), només entre les guardades.
            const data = await fintechGet<Opportunity[]>("/opportunities", {
                params: { saved_only: true, name: term, type },
                signal: AbortSignal.timeout(5000),
            });
            if (requestId !== latestSavedRequest) return;
            set({ savedStatus: "success", savedDetails: "", savedOpportunities: data });
        } catch (error: unknown) {
            if (requestId !== latestSavedRequest) return;
            // Amb la sessió caducada, SessionManager ja porta al login.
            const details = error instanceof ApiError && error.status === 401 ? "" : SAVED_OPPORTUNITIES_ERROR;
            set({ savedStatus: "error", savedDetails: details, savedOpportunities: [] });
        }
    },
    detailStatus: "loading",
    detailId: null,
    detailDetails: "",
    realEstateOpportunity: null,
    fetchRealEstateOpportunity: (id) => withBookmarkChanges(async (mergeBookmark) => {
        const requestId = ++latestDetailRequest;
        set({ detailStatus: "loading", detailId: id, detailDetails: "", realEstateOpportunity: null });
        try {
            const data = await fintechGet<RealEstateOpportunityGetResponse>(`/opportunities/${id}`, {
                signal: AbortSignal.timeout(5000)
            });
            if (requestId !== latestDetailRequest) return;
            set({ detailStatus: "success", realEstateOpportunity: mergeBookmark(data) });
        } catch (error : unknown) {
            if (requestId !== latestDetailRequest) return;
            set({ detailStatus: "error", detailDetails: toErrorMessage(error), realEstateOpportunity: null });
        }
    }),
    refreshRealEstateOpportunity: (id) => withBookmarkChanges(async (mergeBookmark) => {
        // Només actualitza el detall que es mostra, i no invalida una càrrega completa en curs.
        // Si falla, es manté el detall que ja es mostrava.
        const isCurrent = () => get().detailId === id && get().detailStatus === "success";
        if (!isCurrent()) return;
        const data = await readDetailSilently<RealEstateOpportunityGetResponse>(id);
        if (data && isCurrent()) set({ realEstateOpportunity: mergeBookmark(data) });
    }),
    businessOpportunity: null,
    fetchBusinessOpportunity: (id) => withBookmarkChanges(async (mergeBookmark) => {
        const requestId = ++latestDetailRequest;
        set({ detailStatus: "loading", detailId: id, detailDetails: "", businessOpportunity: null });
        try {
            const data = await fintechGet<BusinessOpportunityGetResponse>(`/opportunities/${id}`, {
                signal: AbortSignal.timeout(5000)
            });
            if (requestId !== latestDetailRequest) return;
            set({ detailStatus: "success", businessOpportunity: mergeBookmark(data) });
        } catch (error : unknown) {
            if (requestId !== latestDetailRequest) return;
            set({ detailStatus: "error", detailDetails: toErrorMessage(error), businessOpportunity: null });
        }
    }),
    refreshBusinessOpportunity: (id) => withBookmarkChanges(async (mergeBookmark) => {
        // El mateix que refreshRealEstateOpportunity, per al detall empresarial.
        const isCurrent = () => get().detailId === id && get().detailStatus === "success";
        if (!isCurrent()) return;
        const data = await readDetailSilently<BusinessOpportunityGetResponse>(id);
        if (data && isCurrent()) set({ businessOpportunity: mergeBookmark(data) });
    }),
    commitStatus: "idle",
    commitError: null,
    commitDetails: "",
    commitContribution: async (opportunityId, amountCents, type = "real_estate") => {
        // Evita comprometre dues vegades amb un doble clic a «Confirmar aportación».
        if (get().commitStatus === "loading") return null;
        set({ commitStatus: "loading", commitError: null, commitDetails: "" });
        try {
            const data = await fintechPost<CommitmentResult>(
                `/opportunities/${opportunityId}/commitments`,
                { amount_cents: amountCents },
            );
            const funding = data?.opportunity;
            const validFunding = isCents(funding?.committed_cents) && isCents(funding?.target_amount_cents);
            const isEquity = type === "equity";
            const current = isEquity ? get().businessOpportunity : get().realEstateOpportunity;
            if (current?.id === opportunityId && validFunding) {
                // El detall mostra a l'instant el capital compromès i el percentatge nous.
                const updated = {
                    committed_cents: funding.committed_cents,
                    target_amount_cents: funding.target_amount_cents,
                };
                if (isEquity) {
                    const business = get().businessOpportunity;
                    if (business) set({ businessOpportunity: { ...business, ...updated } });
                } else {
                    const realEstate = get().realEstateOpportunity;
                    if (realEstate) set({ realEstateOpportunity: { ...realEstate, ...updated } });
                }
            } else if (current?.id === opportunityId) {
                // Resposta inesperada: el compromís s'ha fet, tornem a llegir el detall.
                void (isEquity
                    ? get().fetchBusinessOpportunity(opportunityId)
                    : get().fetchRealEstateOpportunity(opportunityId));
            }
            const balance = useWalletStore.getState().applyBalance(data?.wallet);
            set({ commitStatus: "success", commitError: null, commitDetails: "" });
            return {
                amount_cents: amountCents,
                available_cents: balance?.available_cents ?? null,
                estimated_equity: isEquity ? parsePercent(data?.commitment?.estimated_equity) : null,
            };
        } catch (error: unknown) {
            // Un error no canvia ni el saldo ni el capital compromès que es mostren.
            const kind = toCommitmentError(error);
            set({
                commitStatus: "error",
                commitError: kind,
                commitDetails: commitmentErrors(commitmentNoun(type))[kind],
            });
            return null;
        }
    },
    resetCommitment: () => set({ commitStatus: "idle", commitError: null, commitDetails: "" }),
    savingIds: [],
    saveError: null,
    toggleSaved: async (id, saved) => {
        // Evita peticions duplicades amb clics repetits mentre la primera està en curs.
        if (get().savingIds.includes(id)) return false;
        const accountId = useAuthStore.getState().active_account?.id;
        set((state) => ({
            savingIds: [...state.savingIds, id],
            saveError: state.saveError?.id === id ? null : state.saveError,
        }));
        try {
            if (saved) await fintechPut(`/opportunities/${id}/saved`);
            else await fintechDel(`/opportunities/${id}/saved`);
            if (accountId !== useAuthStore.getState().active_account?.id) return false;
            for (const changes of pendingBookmarkReads) changes.set(id, saved);
            // El backend ha confirmat el canvi: el catàleg i el detall obert mostren el mateix estat, i
            // una oportunitat que es deixa de guardar surt de «Oportunidades guardadas».
            set((state) => ({
                opportunities: state.opportunities.map((item) => (item.id === id ? { ...item, saved } : item)),
                savedOpportunities: saved
                    ? state.savedOpportunities
                    : state.savedOpportunities.filter((item) => item.id !== id),
                realEstateOpportunity: state.realEstateOpportunity?.id === id
                    ? { ...state.realEstateOpportunity, saved }
                    : state.realEstateOpportunity,
                businessOpportunity: state.businessOpportunity?.id === id
                    ? { ...state.businessOpportunity, saved }
                    : state.businessOpportunity,
            }));
            return true;
        } catch (error: unknown) {
            // Amb la sessió caducada, SessionManager ja porta al login.
            if (error instanceof ApiError && error.status === 401) return false;
            const message = error instanceof ApiError && error.status === 404 && saved
                ? SAVE_ERRORS.not_available
                : saved ? SAVE_ERRORS.save : SAVE_ERRORS.remove;
            set({ saveError: { id, message } });
            return false;
        } finally {
            set((state) => ({ savingIds: state.savingIds.filter((item) => item !== id) }));
        }
    },
    createStatus: "idle",
    createDetails: "",
    createOpportunity: async (metadata, images) => {
        // Evita crear dues oportunitats amb un doble clic a «Enviar a revisión».
        if (get().createStatus === "loading") return null;
        set({ createStatus: "loading", createDetails: "" });
        const body = new FormData();
        body.append("metadata", JSON.stringify(metadata));
        // L'ordre es conserva: la primera imatge és la portada.
        images.forEach((image) => body.append("images", image));
        try {
            const created = await fintechPost<Opportunity>("/opportunities", body);
            set({ createStatus: "success", createDetails: "" });
            return created;
        } catch (error: unknown) {
            set({ createStatus: "error", createDetails: toCreateOpportunityError(error) });
            return null;
        }
    },
    resetCreation: () => set({ createStatus: "idle", createDetails: "" }),
    publishStatus: "idle",
    publishDetails: "",
    publishFieldErrors: {},
    publishAnnouncement: async (opportunityId, draft) => {
        // Evita publicar dues vegades la mateixa novetat amb un doble clic.
        if (get().publishStatus === "loading") return null;
        const revision = ++publishRevision;
        // La publicació pertany a la sessió que la inicia: si mentrestant s'ha tancat o ha entrat
        // un altre compte, la resposta no pot tocar el formulari ni expulsar la sessió nova.
        const session = getSessionRevision();
        const sameSession = () => session === getSessionRevision();
        set({ publishStatus: "loading", publishDetails: "", publishFieldErrors: {} });
        try {
            // El client no avisa SessionManager d'un 401: el 401 d'una sessió anterior tancaria la nova.
            const created = await fintechPost<AnnouncementRead>(
                `/opportunities/${opportunityId}/announcements`,
                { title: draft.title, message: draft.message },
                { skipSessionRedirect: true },
            );
            // El formulari s'ha tancat mentrestant: la resposta no pot tocar el d'una altra obertura.
            if (!sameSession() || revision !== publishRevision) return null;
            // Publicar no canvia l'oportunitat: no cal tornar a llegir «Mis oportunidades».
            set({ publishStatus: "success", publishDetails: "", publishFieldErrors: {} });
            return created;
        } catch (error: unknown) {
            if (!sameSession()) return null;
            const sessionExpired = error instanceof ApiError && error.status === 401;
            // La sessió que ha publicat és l'actual i ha caducat: SessionManager porta al login.
            if (sessionExpired) notifySessionExpired();
            if (revision !== publishRevision) return null;
            const fieldErrors = error instanceof ApiError && error.status === 422
                ? announcementFieldErrors(error.details)
                : {};
            const hasFieldErrors = Object.keys(fieldErrors).length > 0;
            // Amb la sessió caducada el formulari no mostra res: ja es va cap al login.
            set({
                publishStatus: "error",
                publishDetails: hasFieldErrors || sessionExpired ? "" : PUBLISH_ANNOUNCEMENT_ERROR,
                publishFieldErrors: fieldErrors,
            });
            return null;
        }
    },
    resetPublication: () => {
        // Descarta la publicació en curs: la seva resposta ja no s'aplicarà.
        publishRevision++;
        set({ publishStatus: "idle", publishDetails: "", publishFieldErrors: {} });
    },
    myOpportunitiesStatus: "idle",
    myOpportunitiesError: "",
    myOpportunities: null,
    promoterName: null,
    fetchMyOpportunities: async (userId) => {
        const requestId = ++latestMineRequest;
        set({ myOpportunitiesStatus: "loading", myOpportunitiesError: "" });
        // El nom de l'entitat és opcional: si falla, la pàgina es mostra igualment sense.
        const name = fintechGet<PromotingEntityListItem[]>("/promotingentity", { signal: AbortSignal.timeout(5000) })
            .then((entities) => entities.find((entity) => entity.user_id === userId)?.legal_name ?? null)
            .catch(() => null);
        try {
            const data = await fintechGet<PromoterOpportunities>("/me/opportunities", {
                signal: AbortSignal.timeout(5000),
            });
            const promoterName = await name;
            if (requestId !== latestMineRequest) return;
            set({ myOpportunitiesStatus: "success", myOpportunities: data, promoterName });
        } catch (error: unknown) {
            if (requestId !== latestMineRequest) return;
            const message = error instanceof ApiError && error.status === 403
                ? "forbidden"
                // SessionManager ja porta al login: la pàgina no mostra res.
                : error instanceof ApiError && error.status === 401 ? "" : MY_OPPORTUNITIES_ERROR;
            set({ myOpportunitiesStatus: "error", myOpportunitiesError: message, myOpportunities: null });
        }
    },
    resetMyOpportunities: () => {
        latestMineRequest++;
        set({ myOpportunitiesStatus: "idle", myOpportunitiesError: "", myOpportunities: null, promoterName: null });
    },
}));