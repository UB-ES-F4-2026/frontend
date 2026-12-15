import { create } from "zustand";
import { ApiError, fintechGet, type RequestStatus } from "../service/api";

// Camps comuns a les novetats i als repartiments (backend: NotificationRead i NotificationDetailRead).
interface NotificationBase {
  id: number;
  opportunity_id: number;
  opportunity_title: string;
  // Data de publicació de la novetat o del repartiment.
  published_at: string;
  is_read: boolean;
}

// Un repartiment rebut (US08.1), igual a la llista i al detall. El backend no hi posa cap text,
// només l'import que ha rebut l'usuari: la pàgina el redacta.
export interface DistributionNotification extends NotificationBase {
  type: "distribution";
  amount_cents: number;
}

// Una novetat rebuda, tal com surt a la llista.
export interface AnnouncementItem extends NotificationBase {
  type: "announcement";
  title: string;
  // Una sola línia de fins a 140 caràcters, acabada en «…» si el missatge és més llarg.
  preview: string;
}

// La novetat completa. El missatge pot tenir salts de línia.
export interface AnnouncementDetail extends NotificationBase {
  type: "announcement";
  title: string;
  message: string;
}

export type NotificationItem = AnnouncementItem | DistributionNotification;
export type NotificationDetail = AnnouncementDetail | DistributionNotification;

export const NOTIFICATIONS_ERROR = "No se han podido cargar tus notificaciones.";
export const NOTIFICATION_ERROR = "No se ha podido cargar la notificación.";
// El backend respon 404 tant si no existeix com si és d'un altre usuari.
export const NOTIFICATION_NOT_FOUND = "Esta notificación no existe o no está disponible.";

type Fields = Record<string, unknown>;

const isRecord = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
const isText = (value: unknown): value is string => typeof value === "string";
// El backend no desa les parts de 0 cèntims: tot repartiment rebut és d'un import positiu.
const isAmount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

const NOTIFICATION_TYPES: readonly string[] = ["announcement", "distribution"];
// Un tipus de notificació que aquesta versió encara no sap mostrar.
const isUnknownType = (data: unknown) => isRecord(data) && isText(data.type) && !NOTIFICATION_TYPES.includes(data.type);

// Camps comuns de la llista i del detall; null si en falta algun o no té el tipus esperat.
const parseCommon = (data: Fields): NotificationBase | null => {
  const { id, opportunity_id, opportunity_title, published_at, is_read } = data;
  if (!isId(id) || !isId(opportunity_id) || !isText(opportunity_title)) return null;
  if (!isText(published_at) || typeof is_read !== "boolean") return null;
  return { id, opportunity_id, opportunity_title, published_at, is_read };
};

// En un repartiment, `title`, `preview` i `message` són nuls: no es fan servir.
const parseDistribution = (data: Fields, common: NotificationBase): DistributionNotification | null =>
  isAmount(data.amount_cents) ? { ...common, type: "distribution", amount_cents: data.amount_cents } : null;

const parseItem = (data: unknown): NotificationItem | null => {
  if (!isRecord(data)) return null;
  const common = parseCommon(data);
  if (!common) return null;
  if (data.type === "distribution") return parseDistribution(data, common);
  if (data.type !== "announcement" || !isText(data.title) || !isText(data.preview)) return null;
  return { ...common, type: "announcement", title: data.title, preview: data.preview };
};

// `unread_count` no es fa servir: la història no demana cap indicador. Una notificació d'un tipus
// desconegut no es mostra, però tampoc impedeix veure la resta de la llista.
const parseList = (data: unknown): NotificationItem[] | null => {
  if (!isRecord(data) || !Array.isArray(data.notifications)) return null;
  const items = data.notifications.filter((item) => !isUnknownType(item)).map(parseItem);
  return items.every((item) => item !== null) ? items : null;
};

const parseDetail = (data: unknown): NotificationDetail | null => {
  if (!isRecord(data)) return null;
  const common = parseCommon(data);
  if (!common) return null;
  if (data.type === "distribution") return parseDistribution(data, common);
  if (data.type !== "announcement" || !isText(data.title) || !isText(data.message)) return null;
  return { ...common, type: "announcement", title: data.title, message: data.message };
};

// "" amb la sessió caducada: SessionManager ja porta al login.
const errorDetails = (error: unknown, fallback: string) =>
  error instanceof ApiError && error.status === 401 ? "" : fallback;

interface NotificationState {
  status: "idle" | RequestStatus;
  details: string;
  // De la més recent a la més antiga, en l'ordre en què les envia el backend.
  notifications: NotificationItem[] | null;
  detailStatus: "idle" | RequestStatus | "not_found";
  detailDetails: string;
  notification: NotificationDetail | null;
  fetchNotifications: () => Promise<NotificationItem[] | null>;
  // Consultar el detall deixa la notificació llegida al backend: no s'ha de precarregar.
  fetchNotification: (id: number) => Promise<NotificationDetail | null>;
  resetDetail: () => void;
  reset: () => void;
}

// Només compta l'última consulta de cada tipus; reset() descarta les que encara no han acabat.
let listRevision = 0;
let listController: AbortController | null = null;
let detailRevision = 0;
let detailController: AbortController | null = null;
let detailRequestId: number | null = null;

export const useNotificationStore = create<NotificationState>((set, get) => ({
  status: "idle",
  details: "",
  notifications: null,
  detailStatus: "idle",
  detailDetails: "",
  notification: null,

  fetchNotifications: async () => {
    if (get().status === "loading") return null;
    const revision = ++listRevision;
    listController = new AbortController();
    // La llista que ja hi havia es manté mentre s'actualitza (en tornar del detall).
    set({ status: "loading", details: "" });
    try {
      const data = await fintechGet<unknown>("/me/notifications", { signal: listController.signal });
      if (revision !== listRevision) return null;
      const notifications = parseList(data);
      if (!notifications) throw new Error("Respuesta de notificaciones no válida");
      set({ status: "success", details: "", notifications });
      return notifications;
    } catch (error: unknown) {
      if (revision === listRevision) {
        set({ status: "error", details: errorDetails(error, NOTIFICATIONS_ERROR), notifications: null });
      }
      return null;
    }
  },

  fetchNotification: async (id) => {
    if (get().detailStatus === "loading" && detailRequestId === id) return null;
    const revision = ++detailRevision;
    detailController?.abort();
    detailController = new AbortController();
    detailRequestId = id;
    set({ detailStatus: "loading", detailDetails: "", notification: null });
    try {
      const data = await fintechGet<unknown>(`/me/notifications/${id}`, { signal: detailController.signal });
      if (revision !== detailRevision) return null;
      const notification = parseDetail(data);
      if (!notification) throw new Error("Respuesta de la notificación no válida");
      // Ja és llegida: la llista ho mostra sense esperar a tornar-la a demanar.
      set((state) => ({
        detailStatus: "success",
        detailDetails: "",
        notification,
        notifications: state.notifications?.map((item) => (item.id === id ? { ...item, is_read: true } : item)) ?? null,
      }));
      return notification;
    } catch (error: unknown) {
      if (revision === detailRevision) {
        if (error instanceof ApiError && error.status === 404) {
          set({ detailStatus: "not_found", detailDetails: NOTIFICATION_NOT_FOUND, notification: null });
        } else {
          set({ detailStatus: "error", detailDetails: errorDetails(error, NOTIFICATION_ERROR), notification: null });
        }
      }
      return null;
    }
  },

  resetDetail: () => {
    detailRevision++;
    detailController?.abort();
    detailController = null;
    detailRequestId = null;
    set({ detailStatus: "idle", detailDetails: "", notification: null });
  },

  // En sortir de «Notificaciones» o canviar de compte, les dades anteriors deixen d'existir.
  reset: () => {
    listRevision++;
    listController?.abort();
    listController = null;
    get().resetDetail();
    set({ status: "idle", details: "", notifications: null });
  },
}));
