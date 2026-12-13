import { parseEuroAmount } from "../../service/money";
import { DISTRIBUTION_ERRORS } from "../../store/useDistributionStore";

export type DistributionAmountCheck =
  | { cents: number }
  | { error: string; insufficientBalance: boolean };

// Valida «Importe a repartir» abans d'obrir el resum (US08.1): obligatori, superior a 0, amb dos
// decimals com a màxim i sense superar el saldo disponible. El backend ho torna a comprovar.
export const checkDistributionAmount = (text: string, availableCents: number): DistributionAmountCheck => {
  const parsed = parseEuroAmount(text);
  if ("error" in parsed || parsed.cents <= 0) {
    return { error: DISTRIBUTION_ERRORS.invalid_amount, insufficientBalance: false };
  }
  if (parsed.cents > availableCents) {
    return { error: DISTRIBUTION_ERRORS.insufficient_balance, insufficientBalance: true };
  }
  return { cents: parsed.cents };
};
