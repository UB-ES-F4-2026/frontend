import { Link } from "react-router";
import Icon from "../opportunities/common/OpportunityIcon";
import type { ModerationSection } from "./moderationSections";

interface ModerationSectionCardProps {
  section: ModerationSection;
  // null mentre no hi ha dades vàlides (càrrega o error): no es mostra cap xifra, ni tan sols 0.
  count: number | null;
}

// Caixa d'una secció del panell: icona, títol, recompte i enllaç a la seva llista.
export default function ModerationSectionCard({ section, count }: ModerationSectionCardProps) {
  return (
    <Link
      to={section.to}
      className="flex items-center gap-4 rounded-2xl border border-border bg-background p-5 shadow-sm transition-colors hover:border-warning focus-visible:outline-2 focus-visible:outline-warning"
    >
      <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-xl bg-warning text-warning-foreground">
        <Icon name={section.icon} size={28} className="stroke-2" />
      </span>
      <span aria-hidden="true" className="h-12 w-px shrink-0 bg-foreground/60" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-lg font-semibold text-foreground">{section.title}</span>
        {count !== null && <span className="text-4xl font-bold tabular-nums text-foreground">{count}</span>}
      </span>
      <Icon name="next" size={24} className="shrink-0 text-foreground" />
    </Link>
  );
}
