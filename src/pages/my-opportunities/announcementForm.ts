// Formulari «Publicar novedad» (US06.3): els mateixos límits que AnnouncementCreate del backend.
export const ANNOUNCEMENT_TITLE_MAX_LENGTH = 150;
export const ANNOUNCEMENT_MESSAGE_MAX_LENGTH = 5000;

export const REQUIRED_FIELD = "Este campo es obligatorio.";

export interface AnnouncementDraft {
  title: string;
  message: string;
}

export type AnnouncementErrors = Partial<Record<keyof AnnouncementDraft, string>>;

// El backend treu els espais dels extrems abans de validar: un text només amb espais és buit.
// Retorna els errors per camp o el cos que s'ha d'enviar, ja retallat.
export const checkAnnouncement = (
  draft: AnnouncementDraft,
): { errors: AnnouncementErrors } | { value: AnnouncementDraft } => {
  const value = { title: draft.title.trim(), message: draft.message.trim() };
  const errors: AnnouncementErrors = {};
  if (!value.title) errors.title = REQUIRED_FIELD;
  if (!value.message) errors.message = REQUIRED_FIELD;
  return Object.keys(errors).length > 0 ? { errors } : { value };
};
