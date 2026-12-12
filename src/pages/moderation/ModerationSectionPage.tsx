import { Link } from "react-router";
import { buttonVariants, Card } from "@heroui/react";
import type { ModerationActivityType } from "../../store/useModerationStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { MODERATION_HOME, sectionFor } from "./moderationSections";

// Llista d'una secció de moderació. De moment només reserva la ruta i la navegació des del panell
// (US07.0): el contingut i les operacions arriben amb la US07.1, la US07.2 i la US07.4.
export default function ModerationSectionPage({ activity }: { activity: ModerationActivityType }) {
  const section = sectionFor(activity);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex max-w-3xl flex-col gap-6">
        <Link to={MODERATION_HOME} className={`${buttonVariants({ variant: "outline" })} w-fit`}>
          <Icon name="back" size={18} />
          Volver al panel
        </Link>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">{section.title}</h1>
        <Card className="flex flex-col items-center gap-1 border border-dashed border-border p-8 text-center shadow-none">
          <h2 className="text-lg font-semibold text-foreground">Sección en preparación</h2>
          <p className="text-sm text-muted">Esta lista estará disponible próximamente.</p>
        </Card>
      </div>
    </div>
  );
}
