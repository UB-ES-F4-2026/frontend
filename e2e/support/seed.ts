// Dades que crea `backend/seed_e2e_testing_data.py` i que els fluxos donen per fetes.
//
// Regles (les mateixes que documenta el seed):
// - Les carteres de referència (`inversora.e2e` i `promotora.e2e`) són de NOMÉS LECTURA.
//   Un flux que aporta saldo registra el seu propi usuari (`createAccount`).
// - La moderadora només completa les bessones mutables del mateix test que les finança.
//   Això consumeix també la reserva de `capital.e2e` d'aquella bessona; cap test n'afirma el saldo global.
// - La cartera de `promotora.e2e` no rep compromisos de cap flux: els seus imports són fixos.
// - Les oportunitats de `MUTABLE` són les úniques on es compromet saldo, i cadascuna és d'un
//   sol flux. Les bessones es trien en temps d'execució perquè un reintent en trobi una de lliure.
import { E2E_PASSWORD } from "./accounts";

export const SEEDED_INVESTOR = { email: "inversora.e2e@fintech.com", password: E2E_PASSWORD };
export const SEEDED_MODERATOR = { email: "moderadora.e2e@fintech.com", password: E2E_PASSWORD };
export const SEEDED_PROMOTER = {
  email: "promotora.e2e@fintech.com",
  password: E2E_PASSWORD,
  legalName: "Promotora Determinista E2E S.L.",
};

// Propietària de les oportunitats on escriuen els fluxos (`MUTABLE`). Té l'aportació inicial de
// `MUTABLE.commitmentRetirement`, una oportunitat en finançament (US03.2 c8). També és de només
// lectura, amb una excepció: el flux de «Publicar novedad» (US06.3) hi publica, i només a
// `ANNOUNCEMENTS_OPPORTUNITY`.
export const SEEDED_FLOWS_PROMOTER = {
  email: "promotora.flujos.e2e@fintech.com",
  password: E2E_PASSWORD,
  legalName: "Promotora de Flujos E2E S.L.",
};

// L'única oportunitat on un flux publica novetats. Publicar no en canvia imports ni recomptes.
export const ANNOUNCEMENTS_OPPORTUNITY = "Rehabilitación Carrer Major";

// Cartera de només lectura de `promotora.e2e`.
export const PORTFOLIO = {
  realEstateInFunding: "Piso en Girona",
  landWithoutMap: "Parcela Rústica Cadí",
  equityInFunding: "Cervecera artesana en Girona",
  funded: "Nave Logística Objetivo Cumplido",
  expired: "Hostal Rural Plazo Vencido",
  pendingReview: "Coworking Pendiente de Revisión",
  closed: "Obrador Cierre Anticipado",
  rejected: "Proyecto Rechazado No Visible",
} as const;

// US08.2: compte de només lectura amb dues adquisicions completades. El seed hi fa tres repartiments
// a la immobiliària i cap a l'empresa.
export const COMPLETED_ACQUISITIONS = {
  promoter: { email: "adquisicions.promotora.e2e@fintech.com", password: E2E_PASSWORD },
  distributed: "Adquisició completada E2E real_estate",
  withoutDistributions: "Adquisició completada E2E equity",
  // Del més recent al més antic.
  distributionsCents: [120_000, 3_333, 10_000],
} as const;

// US08.3: mateixa cartera de només lectura, amb dues aportacions immobiliàries agrupades.
// Els imports són les parts de cada compte, mai el total que reparteix l'entitat.
export const RECEIVED_DISTRIBUTIONS = {
  investor: { email: "adquisicions.inversora.e2e@fintech.com", password: E2E_PASSWORD },
  investorShares: [96_000, 2_666, 8_000],
  promoterShares: [24_000, 667, 2_000],
  realEstateContributions: [30_000, 50_000],
  equityContributions: [80_000],
  investedPerOpportunity: 80_000,
  availableCents: 146_666,
} as const;

// US08.1: repartir exigeix una oportunitat pròpia amb l'adquisició completada, i cap flux no la pot
// publicar. Per això el flux de «Repartir fondos» escriu amb aquests comptes del seed: tres
// conjunts idèntics, un per intent (1 execució + 2 reintents), que cap altre flux fa servir. A
// `completed`, l'entitat hi té el 20 % i la inversora el 80 %; `pendingAcquisition` està
// finançada, però l'adquisició no s'ha completat.
export const DISTRIBUTION_SETS = [1, 2, 3].map((number) => ({
  promoter: { email: `repartiments.promotora.${number}.e2e@fintech.com`, password: E2E_PASSWORD },
  investor: { email: `repartiments.inversora.${number}.e2e@fintech.com`, password: E2E_PASSWORD },
  completed: `Reparto E2E ${number}`,
  pendingAcquisition: `Reparto E2E ${number} pendiente de adquisición`,
}));
// Saldos inicials de cada conjunt, en cèntims. Si l'entitat encara té el seu, cap intent l'ha fet servir.
export const DISTRIBUTION_PROMOTER_WALLET = { available: 100_000, committed: 20_000 };
export const DISTRIBUTION_INVESTOR_WALLET = { available: 0, committed: 80_000 };

// Oportunitats on escriuen els fluxos; cada una pertany a un sol flux.
export const MUTABLE = {
  realEstateCommitment: "Residencial Riera Alta",
  equityInvestment: "Movilidad Eléctrica Garraf",
  realEstateTwins: "Ático Último Tramo",
  equityTwins: "Biotech Ronda Final",
  // US03.2: s'hi compromet i es retira saldo. Té 1.000,00 € d'aportació inicial de la promotora.
  commitmentRetirement: "Coliving Poble Sec",
} as const;
