import { phoneCountries } from "../auth/phoneCountries";

// El backend desa el telèfon en E.164 (+34612345678). Per llegir-lo millor se separa el prefix del
// país; cap prefix de la llista en conté un altre, així que només n'hi pot coincidir un. Els
// números espanyols s'agrupen com al registre (612 345 678). Un format desconegut es mostra tal qual.
export function formatPhone(phone: string): string {
  if (!/^\+\d+$/.test(phone)) return phone;
  const prefix = phoneCountries.find((country) => phone.startsWith(country.prefix))?.prefix;
  if (!prefix || phone.length === prefix.length) return phone;
  const national = phone.slice(prefix.length);
  const grouped = prefix === "+34" && national.length === 9 ? national.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3") : national;
  return `${prefix} ${grouped}`;
}
