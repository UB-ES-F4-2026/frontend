import type { FundingStatus } from "../../../store/useOpportunityStore";
import { FUNDING_STATUS_DOTS, FUNDING_STATUS_LABELS } from "./opportunityStatus";

// `label` substitueix el text de l'estat quan la pantalla en sap més (p. ex. «Adquisición completada»).
export default function FundingStatusChip({ status, label }: { status: FundingStatus; label?: string }) {
  return (
    <span className="inline-flex w-fit items-center gap-2 rounded-full border border-border bg-muted/10 px-3 py-1 text-xs font-semibold text-foreground">
      <span aria-hidden="true" className={`size-2 rounded-full ${FUNDING_STATUS_DOTS[status]}`} />
      {label ?? FUNDING_STATUS_LABELS[status]}
    </span>
  );
}
