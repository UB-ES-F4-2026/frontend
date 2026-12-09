import { matchPath } from "react-router";

export interface MySpaceSection {
  label: string;
  to: string;
  // Només per a comptes amb entitat promotora (US01.10, criteris 4 i 5).
  promoterOnly?: boolean;
}

// Pestanyes de «Mi espacio» en l'ordre de la US01.10. «Mis datos» i «Oportunidades guardadas» de
// moment només reserven la pestanya i la ruta: el contingut arriba amb les tasques que en depenen.
// Les seccions que ja existien conserven les seves rutes: els enllaços i els fluxos de saldo i
// creació no canvien.
export const MY_SPACE_SECTIONS: readonly MySpaceSection[] = [
  { label: "Mis datos", to: "/my-data" },
  { label: "Mi saldo", to: "/my-balance" },
  { label: "Mis inversiones", to: "/my-investments" },
  { label: "Oportunidades guardadas", to: "/saved-opportunities" },
  { label: "Mis oportunidades", to: "/my-opportunities", promoterOnly: true },
];

// «Mi espacio» s'obre a la primera secció, «Mis datos».
export const MY_SPACE_HOME = MY_SPACE_SECTIONS[0].to;

export const mySpaceSectionsFor = (isPromoter: boolean) =>
  MY_SPACE_SECTIONS.filter((section) => isPromoter || !section.promoterOnly);

// Una secció o qualsevol pantalla que en penja (ingrés, retirada, creació d'una oportunitat).
export const isMySpacePath = (pathname: string) =>
  MY_SPACE_SECTIONS.some(({ to }) => matchPath({ path: to, end: false }, pathname) !== null);
