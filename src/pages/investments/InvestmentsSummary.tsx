import { formatEuroCents } from "../../service/money";
import type { InvestmentsSummary as Summary } from "../../store/useInvestmentStore";
import SummaryStat from "../opportunities/common/SummaryStat";

// Resum de «Mis inversiones» (US08.3), amb els totals del backend: el capital invertit i el total
// rebut de les inversions completades, i els compromisos reservats, que coincideixen amb el saldo
// compromès de «Mi saldo».
export default function InvestmentsSummary({ summary }: { summary: Summary }) {
  return (
    <dl aria-label="Resumen" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <SummaryStat label="Capital invertido" value={formatEuroCents(summary.total_invested_cents)} highlighted />
      <SummaryStat label="Total recibido" value={formatEuroCents(summary.total_received_cents)} />
      <SummaryStat label="Compromisos reservados" value={formatEuroCents(summary.total_committed_cents)} />
    </dl>
  );
}
