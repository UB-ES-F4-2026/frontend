import type { ComponentType } from "react";
import type { OpportunityCreateMetadata, OpportunityType } from "../../../store/useOpportunityStore";
import type { EditableOpportunity } from "../../../store/useOpportunityEditStore";
import RealEstateStep from "./real-estate/RealEstateStep";
import {
  EMPTY_REAL_ESTATE,
  realEstateDraftFrom,
  realEstateSummary,
  toRealEstatePayload,
  validateRealEstate,
  type RealEstateDraft,
} from "./real-estate/realEstateDraft";
import BusinessStep from "./business/BusinessStep";
import {
  businessDraftFrom,
  businessFundingSummary,
  businessSummary,
  EMPTY_BUSINESS,
  toBusinessPayload,
  validateBusiness,
  type BusinessDraft,
} from "./business/businessDraft";

// Punt d'extensió del formulari de creació i d'edició: el flux comú (Información general,
// Financiación i Revisión) és el mateix per a tots dos tipus, i cada tipus aporta el seu pas intermedi.

export type TypeStepErrors = Partial<Record<string, string>>;

export interface TypeStepProps<Data> {
  value: Data;
  onChange: (value: Data) => void;
  errors: TypeStepErrors;
}

export interface TypeStep<Data> {
  // Nom del pas a l'indicador i a la revisió: «Inmueble» o «Empresa».
  label: string;
  initial: Data;
  Form: ComponentType<TypeStepProps<Data>>;
  // Errors per camp; buit si es pot continuar.
  validate: (value: Data) => TypeStepErrors;
  // Files [etiqueta, valor] del resum a «Revisión».
  summary: (value: Data) => [string, string][];
  // Files que depenen de l'objectiu de finançament (p. ex. la participació oferta). Es mostren al
  // pas «Financiación», actualitzades mentre s'escriu, i a la seva secció del resum.
  fundingSummary?: (value: Data, targetCents: number | null) => [string, string][];
  // Part pròpia del cos de POST /api/opportunities.
  toPayload: (value: Data) => Pick<OpportunityCreateMetadata, "real_estate" | "business">;
  // Dades desades de l'oportunitat → camps del pas, per editar-la (US06.2).
  fromOpportunity: (opportunity: EditableOpportunity) => Data;
}

export interface OpportunityTypeConfig<Data> {
  type: OpportunityType;
  title: string;
  editTitle: string;
  step: TypeStep<Data>;
}

export const REAL_ESTATE_TYPE: OpportunityTypeConfig<RealEstateDraft> = {
  type: "real_estate",
  title: "Nueva oportunidad inmobiliaria",
  editTitle: "Editar oportunidad inmobiliaria",
  step: {
    label: "Inmueble",
    initial: EMPTY_REAL_ESTATE,
    Form: RealEstateStep,
    validate: validateRealEstate,
    summary: realEstateSummary,
    toPayload: toRealEstatePayload,
    fromOpportunity: (opportunity) =>
      opportunity.real_estate ? realEstateDraftFrom(opportunity.real_estate) : EMPTY_REAL_ESTATE,
  },
};

export const EQUITY_TYPE: OpportunityTypeConfig<BusinessDraft> = {
  type: "equity",
  title: "Nueva oportunidad empresarial",
  editTitle: "Editar oportunidad empresarial",
  step: {
    label: "Empresa",
    initial: EMPTY_BUSINESS,
    Form: BusinessStep,
    validate: validateBusiness,
    summary: businessSummary,
    fundingSummary: businessFundingSummary,
    toPayload: toBusinessPayload,
    fromOpportunity: (opportunity) => (opportunity.business ? businessDraftFrom(opportunity.business) : EMPTY_BUSINESS),
  },
};
