import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { Alert, Button, buttonVariants, Spinner } from "@heroui/react";
import {
  MODERATION_FORBIDDEN,
  useModerationStore,
  type PendingReview,
  type ReviewDecision,
} from "../../store/useModerationStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { TYPE_LABELS } from "../opportunities/common/opportunityStatus";
import { MODERATION_HOME } from "./moderationSections";
import OpportunityDetailModal from "./OpportunityDetailModal";
import ReviewDecisionDialog from "./ReviewDecisionDialog";

const PRIMARY = "bg-warning text-warning-foreground hover:bg-warning/90";

const HEADER = "px-4 py-4 text-sm font-semibold text-muted sm:px-6";
const CELL = "px-4 py-5 align-middle sm:px-6";

const titleId = (id: number) => `pending-review-${id}`;

// «Pendientes de revisión» (US07.1): les oportunitats que esperen la decisió d'un moderador. Segueix
// el patró de la US07.2: el nom obre la fitxa només de consulta i les decisions es prenen a la llista.
export default function PendingReviewsPage() {
  const status = useModerationStore((state) => state.reviewsStatus);
  const error = useModerationStore((state) => state.reviewsError);
  const reviews = useModerationStore((state) => state.reviews);
  const fetchReviews = useModerationStore((state) => state.fetchReviews);
  const decidingId = useModerationStore((state) => state.decidingId);
  const result = useModerationStore((state) => state.reviewResult);
  const resetReview = useModerationStore((state) => state.resetReview);
  const [openId, setOpenId] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<{ review: PendingReview; decision: ReviewDecision } | null>(null);

  // Cada visita torna a consultar el backend i comença sense el resultat d'una decisió anterior.
  useEffect(() => {
    resetReview();
    void fetchReviews();
    return resetReview;
  }, [fetchReviews, resetReview]);

  // El backend no reconeix el compte com a moderador: es denega sense cap missatge.
  if (status === "error" && error === MODERATION_FORBIDDEN) return <Navigate to="/" replace />;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Pendientes de revisión</h1>
          <p className="mt-2 text-muted">
            Revisa las oportunidades propuestas por las entidades promotoras antes de su publicación.
          </p>
        </div>
        <Link to={MODERATION_HOME} className={`${buttonVariants({ variant: "outline" })} w-fit shrink-0`}>
          <Icon name="back" size={18} />
          Volver al panel
        </Link>
      </div>

      {/* Resultat de l'última decisió; la llista continua disponible a sota. */}
      {result && (
        <div role={result.kind === "success" ? "status" : "alert"} className="mt-8">
          <Alert status={result.kind === "success" ? "success" : "danger"}>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{result.message}</Alert.Description>
            </Alert.Content>
          </Alert>
        </div>
      )}

      <div className="mt-8">
        {(status === "idle" || status === "loading") && (
          <p role="status" className="flex items-center gap-3 py-12 text-muted">
            <Spinner size="sm" color="current" aria-hidden="true" />
            Cargando las oportunidades pendientes…
          </p>
        )}

        {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
        {status === "error" && error && (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-background p-6">
            <p className="text-sm text-danger">{error}</p>
            <Button variant="secondary" onPress={() => void fetchReviews()}>
              Reintentar
            </Button>
          </div>
        )}

        {status === "success" && reviews.length === 0 && (
          // Sobre el fons de la pàgina, com al mockup.
          <p className="py-16 text-center text-muted">No hay oportunidades pendientes de revisión.</p>
        )}

        {status === "success" && reviews.length > 0 && (
          // En pantalles estretes la taula es desplaça dins de la seva targeta, no la pàgina.
          <div className="overflow-x-auto rounded-2xl border border-border bg-background">
            <table className="w-full min-w-3xl border-collapse text-left">
              <caption className="sr-only">Pendientes de revisión</caption>
              <thead>
                <tr className="border-b border-border bg-muted/10">
                  <th scope="col" className={HEADER}>Oportunidad</th>
                  <th scope="col" className={HEADER}>Tipo de activo</th>
                  <th scope="col" className={HEADER}>Entidad promotora</th>
                  <th scope="col" className={HEADER}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {reviews.map((review) => (
                  <tr key={review.id} className="border-b border-border last:border-b-0">
                    <td className={CELL}>
                      {/* Obre una finestra, no navega: és un botó amb aspecte d'enllaç. */}
                      <button
                        id={titleId(review.id)}
                        type="button"
                        onClick={() => setOpenId(review.id)}
                        className="text-left font-semibold text-foreground underline underline-offset-4 wrap-break-word hover:text-warning focus-visible:outline-2 focus-visible:outline-warning"
                      >
                        {review.title}
                      </button>
                    </td>
                    <td className={CELL}>
                      <span className="rounded-md bg-muted/15 px-2 py-1 text-sm text-foreground">{TYPE_LABELS[review.type]}</span>
                    </td>
                    <td className={`${CELL} text-foreground wrap-break-word`}>{review.promoter_legal_name}</td>
                    <td className={CELL}>
                      {/* Mentre se n'envia una, no se'n pot decidir cap altra (sense dobles enviaments).
                          Totes les files tenen els mateixos botons: el nom diu a quina s'apliquen. */}
                      <div className="flex gap-2">
                        <Button
                          className={PRIMARY}
                          aria-describedby={titleId(review.id)}
                          isDisabled={decidingId !== null}
                          onPress={() => setConfirming({ review, decision: "approve" })}
                        >
                          Aprobar
                        </Button>
                        <Button
                          variant="outline"
                          aria-describedby={titleId(review.id)}
                          isDisabled={decidingId !== null}
                          onPress={() => setConfirming({ review, decision: "reject" })}
                        >
                          Rechazar
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openId !== null && <OpportunityDetailModal opportunityId={openId} onClose={() => setOpenId(null)} />}
      {confirming && (
        <ReviewDecisionDialog
          review={confirming.review}
          decision={confirming.decision}
          onClose={() => setConfirming(null)}
        />
      )}
    </div>
  );
}
