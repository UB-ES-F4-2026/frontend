// Pantalles des d'on s'obre el detall d'una oportunitat i on ha de tornar el seu enllaç «Volver».
// L'origen viatja a l'estat de navegació: es conserva en recarregar i no embruta la URL.
const CATALOG = { path: "/opportunities", label: "Volver a oportunidades" };

const ORIGINS = [
  CATALOG,
  { path: "/my-investments", label: "Volver a mis inversiones" },
  { path: "/saved-opportunities", label: "Volver a oportunidades guardadas" },
  { path: "/my-opportunities", label: "Volver a mis oportunidades" },
];

export const originState = (pathname: string) => ({ from: pathname });

// Sense origen (enllaç directe, pestanya nova) o amb un de desconegut, es torna al catàleg.
export const readOrigin = (state: unknown) => {
  const from = (state as { from?: unknown } | null | undefined)?.from;
  return ORIGINS.find(({ path }) => path === from) ?? CATALOG;
};
