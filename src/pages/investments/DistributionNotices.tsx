import { Link } from "react-router";
import Icon from "../opportunities/common/OpportunityIcon";

export const PROFITABILITY_NOTICE =
  "Los repartos dependen del resultado de cada inversión y pueden ser inferiores o superiores al capital invertido. La plataforma no garantiza ninguna rentabilidad.";

// Avisos de «Mis inversiones» quan hi ha alguna inversió completada (US08.3): on van a parar els
// imports rebuts i que els repartiments no estan garantits.
export default function DistributionNotices() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <p className="flex gap-3 rounded-2xl bg-warning/15 p-4 text-sm text-foreground">
        <Icon name="wallet" size={18} className="mt-0.5 shrink-0" />
        <span>
          Los importes recibidos se suman a tu saldo disponible y puedes retirarlos cuando quieras desde{" "}
          <Link to="/my-balance" className="font-semibold underline underline-offset-4 hover:text-warning">
            «Mi saldo»
          </Link>
          .
        </span>
      </p>
      <p className="flex gap-3 rounded-2xl border border-border bg-muted/10 p-4 text-sm text-muted">
        <Icon name="info" size={18} className="mt-0.5 shrink-0" />
        <span>{PROFITABILITY_NOTICE}</span>
      </p>
    </div>
  );
}
