import { Link } from "react-router";
import { Button, Spinner } from "@heroui/react";
import type { ModerationSummary } from "../../store/useModerationStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { sectionFor } from "./moderationSections";

interface ModerationActivitiesProps {
  status: "idle" | "loading" | "success" | "error";
  summary: ModerationSummary | null;
  error: string;
  onRetry: () => void;
}

// Columna «Actividades pendientes»: les activitats de totes les seccions en una sola llista.
export default function ModerationActivities({ status, summary, error, onRetry }: ModerationActivitiesProps) {
  return (
    <section aria-labelledby="moderation-activities" className="flex flex-col overflow-hidden rounded-2xl border border-border bg-background">
      <div className="m-3 flex items-center gap-4 rounded-xl bg-warning/25 px-5 py-4">
        <Icon name="layers" size={26} className="shrink-0 text-foreground" />
        <span aria-hidden="true" className="h-8 w-px shrink-0 bg-foreground/60" />
        <h2 id="moderation-activities" className="text-xl font-semibold text-foreground">Actividades pendientes</h2>
      </div>

      {(status === "idle" || status === "loading") && (
        <p role="status" className="flex items-center gap-3 px-5 py-8 text-muted">
          <Spinner size="sm" color="current" aria-hidden="true" />
          Cargando las tareas de moderación…
        </p>
      )}

      {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
      {status === "error" && error && (
        <div role="alert" className="flex flex-col items-start gap-3 px-5 py-8">
          <p className="text-sm text-danger">{error}</p>
          <Button variant="secondary" onPress={onRetry}>Reintentar</Button>
        </div>
      )}

      {status === "success" && summary && summary.activities.length === 0 && (
        <p className="flex flex-1 items-center justify-center px-5 py-12 text-center text-lg text-foreground">
          No hay tareas pendientes de moderación.
        </p>
      )}

      {status === "success" && summary && summary.activities.length > 0 && (
        <ul className="mx-3 mb-3 divide-y divide-border">
          {summary.activities.map((activity) => {
            const section = sectionFor(activity.activity_type);
            return (
              <li key={`${activity.activity_type}-${activity.opportunity_id}`}>
                {/* La gestió de cada activitat es fa des de la llista de la seva secció. */}
                <Link
                  to={section.to}
                  className="flex items-center gap-4 px-2 py-4 transition-colors hover:bg-muted/10 focus-visible:outline-2 focus-visible:outline-warning"
                >
                  <span className="min-w-0 flex-1 font-medium text-foreground wrap-break-word">{activity.title}</span>
                  <span className="shrink-0 text-sm text-muted">{section.activityLabel}</span>
                  <Icon name="next" size={20} className="shrink-0 text-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
