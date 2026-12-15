import { useEffect, useRef, useState } from "react";
import { Button, Skeleton } from "@heroui/react";
import { formatEuroCents } from "../../service/money";
import { useDistributionHistoryStore, type Distribution } from "../../store/useDistributionHistoryStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { formatShortDateTime } from "../opportunities/common/opportunityStatus";

const PANEL = "rounded-xl border border-border bg-surface";

// Plegat, només es veuen els més recents: «Ver todo» desplega la resta a la mateixa targeta.
const COLLAPSED_ROWS = 5;

// El total surt de l'historial, que arriba sencer: inclou també els repartiments plegats.
const totalCents = (distributions: Distribution[]) =>
  distributions.reduce((total, { amount_cents }) => total + BigInt(amount_cents), 0n);

// «Repartos» d'una oportunitat amb l'adquisició completada (US08.2): total repartit i cada
// repartiment amb la data, l'hora i l'import. L'hora distingeix dos repartiments iguals del mateix dia.
export default function DistributionHistory({ opportunityId }: { opportunityId: number }) {
  const history = useDistributionHistoryStore((state) => state.histories[opportunityId]);
  const fetchHistory = useDistributionHistoryStore((state) => state.fetchHistory);
  const discardHistory = useDistributionHistoryStore((state) => state.discardHistory);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [expanded, setExpanded] = useState(false);
  const titleId = `distributions-${opportunityId}`;
  const tableId = `${titleId}-table`;

  useEffect(() => {
    void fetchHistory(opportunityId);
    return () => discardHistory(opportunityId);
  }, [opportunityId, fetchHistory, discardHistory]);

  // «Reintentar» desapareix en prémer-lo: el focus passa al títol perquè el teclat no perdi el lloc.
  const retry = () => {
    titleRef.current?.focus();
    void fetchHistory(opportunityId);
  };

  const loading = !history || history.status === "loading";
  const distributions = history?.status === "success" ? history.distributions : [];
  const visible = expanded ? distributions : distributions.slice(0, COLLAPSED_ROWS);

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={loading}
      className="flex flex-col gap-3 border-t border-border pt-5 lg:col-span-full"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h4
          ref={titleRef}
          id={titleId}
          tabIndex={-1}
          className="rounded-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-warning"
        >
          Repartos
        </h4>
        {loading && <Skeleton className="h-4 w-40 rounded-lg" />}
        {distributions.length > 0 && (
          <p className="text-sm text-muted">
            Total repartido{" "}
            <strong className="ml-1 text-lg font-semibold tabular-nums text-foreground">
              {formatEuroCents(totalCents(distributions))}
            </strong>
          </p>
        )}
      </div>

      {loading && (
        <div className={`${PANEL} divide-y divide-border px-4`}>
          <span className="sr-only">Cargando repartos…</span>
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex justify-between gap-4 py-3">
              <Skeleton className="h-4 w-28 rounded-lg" />
              <Skeleton className="h-4 w-20 rounded-lg" />
            </div>
          ))}
        </div>
      )}

      {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
      {history?.status === "error" && history.details && (
        <div className={`${PANEL} flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between`}>
          <p role="alert" className="flex items-center gap-2 text-sm font-medium text-danger">
            <Icon name="info" size={18} className="shrink-0 rotate-180" />
            {history.details}
          </p>
          <Button variant="outline" size="sm" aria-describedby={titleId} onPress={retry}>
            Reintentar
          </Button>
        </div>
      )}

      {history?.status === "success" && distributions.length === 0 && (
        <p className={`${PANEL} flex items-center gap-2 p-4 text-sm text-muted`}>
          <Icon name="distribute" size={18} className="shrink-0" />
          Aún no has hecho ningún reparto.
        </p>
      )}

      {distributions.length > 0 && (
        <div className={`${PANEL} overflow-hidden`}>
          <table id={tableId} aria-labelledby={titleId} className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-medium">Fecha y hora</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Importe</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ id, created_at, amount_cents }) => (
                <tr key={id} className="border-t border-border text-foreground">
                  <td className="px-4 py-3">
                    <time dateTime={created_at}>{formatShortDateTime(created_at)}</time>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                    {formatEuroCents(amount_cents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {distributions.length > COLLAPSED_ROWS && (
            <div className="border-t border-border p-2">
              <Button
                variant="ghost"
                size="sm"
                className="w-full"
                aria-expanded={expanded}
                aria-controls={tableId}
                aria-describedby={titleId}
                onPress={() => setExpanded(!expanded)}
              >
                {expanded ? "Ver menos" : "Ver todo"}
                <Icon name="next" size={16} className={expanded ? "-rotate-90" : "rotate-90"} />
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
