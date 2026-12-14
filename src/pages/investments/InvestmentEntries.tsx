import { useState } from "react";
import { Button } from "@heroui/react";
import { formatEuroCents } from "../../service/money";
import type { Contribution, ReceivedDistribution } from "../../store/useInvestmentStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { formatShortDateTime } from "../opportunities/common/opportunityStatus";

const PANEL = "rounded-xl border border-border bg-surface";

// Plegada, només es veuen les més recents: «Ver todo» desplega la resta a la mateixa targeta,
// com l'historial de repartiments de «Mis oportunidades» (US08.2).
const COLLAPSED_ROWS = 5;

interface InvestmentEntriesProps {
  // Prefix únic a la pàgina per als identificadors del títol i de la taula.
  id: string;
  title: string;
  amountLabel: string;
  // Del més recent al més antic, en l'ordre en què les envia el backend.
  entries: (Contribution | ReceivedDistribution)[];
  // Text quan no n'hi ha cap.
  emptyText?: string;
}

// Aportacions o repartiments rebuts d'una inversió completada (US08.3), amb la data, l'hora i
// l'import. L'hora distingeix dos imports iguals del mateix dia.
export default function InvestmentEntries({ id, title, amountLabel, entries, emptyText }: InvestmentEntriesProps) {
  const [expanded, setExpanded] = useState(false);
  const titleId = `${id}-title`;
  const tableId = `${id}-table`;
  const visible = expanded ? entries : entries.slice(0, COLLAPSED_ROWS);

  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3">
      <h4 id={titleId} className="font-semibold text-foreground">
        {title}
      </h4>

      {entries.length === 0 && emptyText && (
        <p className={`${PANEL} flex items-center gap-2 p-4 text-sm text-muted`}>
          <Icon name="wallet" size={18} className="shrink-0" />
          {emptyText}
        </p>
      )}

      {entries.length > 0 && (
        <div className={`${PANEL} overflow-hidden`}>
          <table id={tableId} aria-labelledby={titleId} className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-medium">Fecha y hora</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">{amountLabel}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ id: entryId, created_at, amount_cents }) => (
                <tr key={entryId} className="border-t border-border text-foreground">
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
          {entries.length > COLLAPSED_ROWS && (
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
