import type { MouseEvent } from "react";
import { useNavigate } from "react-router";
import { useAuthStore } from "../../../store/useAuthStore";
import { useOpportunityStore } from "../../../store/useOpportunityStore";

interface SaveOpportunityButtonProps {
  opportunityId: number;
  title: string;
  saved: boolean;
  className?: string;
}

const BOOKMARK = "M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z";

// Marcador «Guardar» (US02.4): buit si l'oportunitat no està guardada, ple en groc si ho està.
// L'estat que es mostra és el que ha confirmat el backend.
export default function SaveOpportunityButton({ opportunityId, title, saved, className = "" }: SaveOpportunityButtonProps) {
  const navigate = useNavigate();
  const account = useAuthStore((state) => state.active_account);
  const saving = useOpportunityStore((state) => state.savingIds.includes(opportunityId));
  const error = useOpportunityStore((state) =>
    state.saveError?.id === opportunityId ? state.saveError.message : null,
  );
  const toggleSaved = useOpportunityStore((state) => state.toggleSaved);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    // La targeta del catàleg obre el detall en fer-hi clic: el marcador no l'ha d'obrir.
    event.stopPropagation();
    // Sense sessió no es guarda res: primer cal iniciar sessió i tornar-la a guardar.
    if (!account) {
      navigate("/login");
      return;
    }
    void toggleSaved(opportunityId, !saved);
  };

  return (
    <div className={`flex flex-col items-end gap-1 ${className}`}>
      <button
        type="button"
        aria-label={`Guardar «${title}»`}
        aria-pressed={saved}
        aria-busy={saving}
        disabled={saving}
        title={saved ? "Quitar de guardadas" : "Guardar"}
        onClick={handleClick}
        className="grid size-10 shrink-0 place-items-center rounded-lg text-foreground transition-colors hover:bg-muted/15 focus-visible:outline-2 focus-visible:outline-warning disabled:cursor-wait disabled:opacity-60"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          strokeWidth={2}
          strokeLinejoin="round"
          className={`size-6 ${saved ? "fill-warning stroke-warning" : "fill-none stroke-current"}`}
        >
          <path d={BOOKMARK} />
        </svg>
      </button>
      {error && (
        <p role="alert" className="max-w-56 text-right text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
