import { matchPath } from "react-router";

export interface MySpaceSection {
  label: string;
  to: string;
  // Només per a comptes amb entitat promotora (US01.10, criteris 4 i 5).
  promoterOnly?: boolean;
}

// Pestanyes de «Mi espacio» en l'ordre de la US01.10. De moment només hi ha les seccions que ja
// existien; «Mis datos» i «Oportunidades guardadas» s'hi afegiran quan es desenvolupin. Les
// seccions conserven les rutes que ja tenien: els enllaços i els fluxos de saldo i creació no canvien.
export const MY_SPACE_SECTIONS: readonly MySpaceSection[] = [
  { label: "Mi saldo", to: "/my-balance" },
  { label: "Mis inversiones", to: "/my-investments" },
  { label: "Mis oportunidades", to: "/my-opportunities", promoterOnly: true },
];

// «Mi espacio» s'obre a la primera secció.
export const MY_SPACE_HOME = MY_SPACE_SECTIONS[0].to;

export const mySpaceSectionsFor = (isPromoter: boolean) =>
  MY_SPACE_SECTIONS.filter((section) => isPromoter || !section.promoterOnly);

// Una secció o qualsevol pantalla que en penja (ingrés, retirada, creació d'una oportunitat).
export const isMySpacePath = (pathname: string) =>
  MY_SPACE_SECTIONS.some(({ to }) => matchPath({ path: to, end: false }, pathname) !== null);
