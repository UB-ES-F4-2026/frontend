import { Link, useLocation } from "react-router";
import { readOrigin } from "./opportunityOrigin";

const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

// Torna a la pantalla des d'on s'ha obert el detall; si no se sap, al catàleg.
const OpportunityBackLink = () => {
  const { path, label } = readOrigin(useLocation().state);
  return (
    <Link
      to={path}
      className={`inline-flex min-h-12 items-center gap-3 text-sm font-semibold text-foreground underline underline-offset-4 ${FOCUS_RING}`}
    >
      <span aria-hidden="true">←</span> {label}
    </Link>
  );
};

export default OpportunityBackLink;
