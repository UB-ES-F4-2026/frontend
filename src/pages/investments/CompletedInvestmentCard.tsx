import { Link } from "react-router";
import { formatEuroCents } from "../../service/money";
import type { CompletedInvestment } from "../../store/useInvestmentStore";
import FundingStatusChip from "../opportunities/common/FundingStatusChip";
import { originState } from "../opportunities/common/opportunityOrigin";
import { detailPath, TYPE_LABELS } from "../opportunities/common/opportunityStatus";
import InvestmentEntries from "./InvestmentEntries";
import { completedLabel, formatEstimatedEquity } from "./investmentFormat";

// Una inversió en una oportunitat amb l'adquisició completada (US08.3). Totes les aportacions del
// compte hi van agrupades en una sola targeta, perquè els repartiments es calculen per compte i
// oportunitat: el total invertit, el total rebut, cada aportació i cada repartiment rebut una sola
// vegada. Ja no es pot retirar ni mostra el progrés del finançament.
export default function CompletedInvestmentCard({ investment }: { investment: CompletedInvestment }) {
  const { opportunity } = investment;
  const id = `completed-investment-${opportunity.id}`;
  const titleId = `${id}-title`;
  const estimatedEquity = formatEstimatedEquity(investment.estimated_equity);

  return (
    <article
      aria-labelledby={titleId}
      className="grid grid-cols-1 gap-5 rounded-2xl border border-border bg-background p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <h3 id={titleId} className="text-lg font-semibold text-foreground wrap-break-word">
          {opportunity.is_public ? (
            <Link to={detailPath(opportunity)} state={originState("/my-investments")} className="underline underline-offset-4 hover:text-warning">
              {opportunity.title}
            </Link>
          ) : (
            opportunity.title
          )}
        </h3>
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <span className="rounded-md bg-muted/15 px-2 py-0.5 text-xs font-semibold text-foreground">
            {TYPE_LABELS[opportunity.type]}
          </span>
          <span>{completedLabel(investment)}</span>
        </div>
      </div>

      <FundingStatusChip status={opportunity.funding_status} label="Adquisición completada" />

      <div className="flex flex-col gap-2 lg:items-end">
        <dl className="flex flex-wrap gap-x-8 gap-y-3 lg:justify-end lg:text-right">
          <div>
            <dt className="text-xs text-muted">Invertido</dt>
            <dd className="text-2xl font-semibold tabular-nums text-foreground">
              {formatEuroCents(investment.invested_cents)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Total recibido</dt>
            <dd className="text-2xl font-semibold tabular-nums text-foreground">
              {formatEuroCents(investment.received_cents)}
            </dd>
          </div>
        </dl>
        {estimatedEquity && (
          <dl className="flex items-baseline gap-1 text-xs">
            <dt className="text-muted">Participación estimada</dt>
            <dd className="font-semibold tabular-nums text-foreground">{estimatedEquity}</dd>
          </dl>
        )}
      </div>

      {/* En pantalla ampla, les aportacions al costat dels repartiments; en mòbil, a sobre. */}
      <div className="grid grid-cols-1 gap-5 border-t border-border pt-5 lg:col-span-full lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <InvestmentEntries
          id={`${id}-contributions`}
          title="Tus aportaciones"
          amountLabel="Importe"
          entries={investment.contributions}
        />
        <InvestmentEntries
          id={`${id}-distributions`}
          title="Repartos recibidos"
          amountLabel="Importe recibido"
          entries={investment.distributions}
          emptyText="Aún no has recibido ningún reparto."
        />
      </div>
    </article>
  );
}
