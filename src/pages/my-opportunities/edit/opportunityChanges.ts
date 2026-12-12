import { formatAmountCents } from "../../../service/money";
import type { EditableOpportunity, OpportunityUpdate } from "../../../store/useOpportunityEditStore";
import type { OpportunityCreateMetadata } from "../../../store/useOpportunityStore";
import {
  buildMetadata,
  isNewImage,
  isoToMadridLocal,
  validateFunding,
  type DraftImage,
  type FundingValues,
  type StoredImage,
} from "../create/opportunityDraft";
import type { OpportunityTypeConfig } from "../create/opportunityTypes";
import type { OpportunityDrafts } from "../create/OpportunityForm";

// Edició d'una oportunitat (US06.2): de les dades desades als camps del formulari, i dels camps
// al PATCH, que només porta el que ha canviat.

export interface OpportunityChanges {
  update: OpportunityUpdate;
  // Imatges noves, en ordre: el backend les afegeix darrere de les que es conserven.
  files: File[];
}

// Dades desades → camps del formulari, amb el mateix format que si s'haguessin escrit.
export const toDrafts = <Data>(
  config: OpportunityTypeConfig<Data>,
  opportunity: EditableOpportunity,
): OpportunityDrafts<Data> => ({
  general: {
    title: opportunity.title,
    description: opportunity.description,
    municipality: opportunity.location.municipality,
    province: opportunity.location.province,
    country: opportunity.location.country,
    images: opportunity.images.map(({ id, url, position }): StoredImage => ({ id, url, position })),
  },
  specific: config.step.fromOpportunity(opportunity),
  funding: {
    target: formatAmountCents(opportunity.target_amount_cents),
    minimum: opportunity.minimum_contribution_cents === null ? "" : formatAmountCents(opportunity.minimum_contribution_cents),
    deadline: isoToMadridLocal(opportunity.deadline),
    initial: opportunity.initial_contribution_cents ? formatAmountCents(opportunity.initial_contribution_cents) : "",
  },
});

const storedIds = (images: DraftImage[]) =>
  images.filter((image): image is StoredImage => !isNewImage(image)).map((image) => image.id);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Camps de `after` que difereixen de `before`. Sense `before`, tots. Les dades de l'immoble o de
// l'empresa s'envien senceres si en canvia alguna: així els camps condicionals que deixen d'aplicar
// (p. ex. les viviendas en passar a Comercial) arriben buits i el backend no conserva els antics.
const diffMetadata = (before: OpportunityCreateMetadata | null, after: OpportunityCreateMetadata) => {
  const update: OpportunityUpdate = {};
  const changed = (key: keyof OpportunityCreateMetadata) => before === null || !same(before[key], after[key]);
  if (changed("title")) update.title = after.title;
  if (changed("description")) update.description = after.description;
  if (changed("location")) update.location = after.location;
  if (changed("target_amount_cents")) update.target_amount_cents = after.target_amount_cents;
  if (changed("minimum_contribution_cents")) update.minimum_contribution_cents = after.minimum_contribution_cents;
  // El mateix instant pot arribar escrit de dues maneres («…Z» o «…+00:00»).
  if (before === null || Date.parse(before.deadline) !== Date.parse(after.deadline)) update.deadline = after.deadline;
  // null treu l'aportació inicial i retorna l'import al saldo.
  if (changed("initial_contribution_cents")) update.initial_contribution_cents = after.initial_contribution_cents;
  if (after.real_estate && changed("real_estate")) update.real_estate = after.real_estate;
  if (after.business && changed("business")) update.business = after.business;
  return update;
};

// Canvis entre les dades que tenia l'oportunitat i les validades ara, o null si no n'hi ha cap.
export const buildChanges = <Data>(
  config: OpportunityTypeConfig<Data>,
  initial: OpportunityDrafts<Data>,
  drafts: OpportunityDrafts<Data>,
  funding: FundingValues,
): OpportunityChanges | null => {
  const metadataOf = (values: OpportunityDrafts<Data>, conditions: FundingValues) =>
    buildMetadata(config.type, values.general, conditions, config.step.toPayload(values.specific));
  // Les condicions desades ja complien les regles en desar-se: no es tornen a comprovar ni el
  // saldo ni la data límit. Si no es poden llegir (dades antigues), s'envia tot.
  const saved = validateFunding(initial.funding, Number.MAX_SAFE_INTEGER, 0);
  const before = "values" in saved ? metadataOf(initial, saved.values) : null;
  const update = diffMetadata(before, metadataOf(drafts, funding));

  const keptIds = storedIds(drafts.general.images);
  if (!same(keptIds, storedIds(initial.general.images))) update.image_ids = keptIds;
  const files = drafts.general.images.filter(isNewImage);

  return Object.keys(update).length > 0 || files.length > 0 ? { update, files } : null;
};
