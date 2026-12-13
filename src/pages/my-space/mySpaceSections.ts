import { matchPath } from "react-router";

export interface MySpaceSection {
  label: string;
  to: string;
  // Només per a comptes amb entitat promotora (US01.10, criteris 4 i 5).
  promoterOnly?: boolean;
}

// Pestanyes de «Mi espacio» en l'ordre de la US01.10. «Oportunidades guardadas» de moment només
// reserva la pestanya i la ruta: el contingut arriba amb la US02.4. Les seccions que ja existien
// conserven les seves rutes: els enllaços i els fluxos de saldo i creació no canvien.
// «Notificaciones» (US05.3) és per a tots els comptes: va just abans de «Mis oportunidades», que
// continua sent l'última pestanya (US01.10 c4).
export const MY_SPACE_SECTIONS: readonly MySpaceSection[] = [
  { label: "Mis datos", to: "/my-data" },
  { label: "Mi saldo", to: "/my-balance" },
  { label: "Mis inversiones", to: "/my-investments" },
  { label: "Oportunidades guardadas", to: "/saved-opportunities" },
  { label: "Notificaciones", to: "/notifications" },
  { label: "Mis oportunidades", to: "/my-opportunities", promoterOnly: true },
];

// «Mi espacio» s'obre a la primera secció, «Mis datos».
export const MY_SPACE_HOME = MY_SPACE_SECTIONS[0].to;

export const mySpaceSectionsFor = (isPromoter: boolean) =>
  MY_SPACE_SECTIONS.filter((section) => isPromoter || !section.promoterOnly);

// Una secció o qualsevol pantalla que en penja (ingrés, retirada, creació d'una oportunitat).
export const isMySpacePath = (pathname: string) =>
  MY_SPACE_SECTIONS.some(({ to }) => matchPath({ path: to, end: false }, pathname) !== null);
