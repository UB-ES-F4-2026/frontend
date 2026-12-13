// Clau d'idempotència (UUID v4) per a una operació que no s'ha de fer dues vegades si es reintenta.
// `crypto.randomUUID` només existeix en contextos segurs (HTTPS o localhost); fora d'aquests, la
// clau es construeix amb `crypto.getRandomValues`, que hi és sempre.
export const newIdempotencyKey = (): string => {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  // Versió 4 i variant RFC 4122.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
