import { useEffect } from "react";
import { Link } from "react-router";
import { buttonVariants } from "@heroui/react";
import NoPermissionNotice from "../../components/NoPermissionNotice";
import { MODERATION_FORBIDDEN, useModerationStore } from "../../store/useModerationStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { MY_SPACE_HOME } from "../my-space/mySpaceSections";
import ModerationActivities from "./ModerationActivities";
import ModerationSectionCard from "./ModerationSectionCard";
import { MODERATION_SECTIONS } from "./moderationSections";

// Panell de moderació (US07.0): resum de les tres seccions i les activitats pendients. Les decisions
// sobre cada oportunitat es prenen a les llistes de cada secció (US07.1, US07.2 i US07.4).
export default function ModerationPanelPage() {
  const status = useModerationStore((state) => state.status);
  const error = useModerationStore((state) => state.error);
  const summary = useModerationStore((state) => state.summary);
  const fetchSummary = useModerationStore((state) => state.fetchSummary);

  // Cada visita torna a consultar el backend: els pendents canvien amb el temps.
  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  // El backend no reconeix el compte com a moderador.
  if (status === "error" && error === MODERATION_FORBIDDEN) return <NoPermissionNotice />;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Panel de moderación</h1>
          <p className="mt-2 text-muted">Consulta y gestiona las oportunidades que requieren tu atención.</p>
        </div>
        <Link to={MY_SPACE_HOME} className={`${buttonVariants({ variant: "outline" })} w-fit shrink-0`}>
          <Icon name="back" size={18} />
          Volver a Mi espacio
        </Link>
      </div>

      <div className="mt-8 grid gap-4 rounded-3xl bg-muted/10 p-3 sm:p-4 lg:grid-cols-2">
        <ul aria-label="Secciones de moderación" className="flex flex-col gap-4">
          {MODERATION_SECTIONS.map((section) => (
            <li key={section.to}>
              <ModerationSectionCard
                section={section}
                count={status === "success" && summary ? section.count(summary) : null}
              />
            </li>
          ))}
        </ul>
        <ModerationActivities status={status} summary={summary} error={error} onRetry={() => void fetchSummary()} />
      </div>
    </div>
  );
}
