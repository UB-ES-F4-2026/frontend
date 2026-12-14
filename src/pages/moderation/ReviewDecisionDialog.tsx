import { AlertDialog, Button, Spinner } from "@heroui/react";
import { useModerationStore, type PendingReview, type ReviewDecision } from "../../store/useModerationStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { TYPE_LABELS } from "../opportunities/common/opportunityStatus";

interface ReviewDecisionDialogProps {
  review: PendingReview;
  decision: ReviewDecision;
  onClose: () => void;
}

const PRIMARY = "bg-warning text-warning-foreground hover:bg-warning/90";

// Textos de cada confirmació (US07.1, criteri 4).
const COPY = {
  approve: {
    heading: "Aprobar oportunidad",
    icon: "check",
    question: (title: string) => `¿Quieres aprobar "${title}" y publicarla en el catálogo?`,
    confirm: "Aprobar y publicar",
    sending: "Aprobando…",
  },
  reject: {
    heading: "Rechazar oportunidad",
    icon: "close",
    question: (title: string) => `¿Quieres rechazar "${title}"? La oportunidad no se publicará en el catálogo.`,
    confirm: "Rechazar oportunidad",
    sending: "Rechazando…",
  },
} as const;

// Confirmació d'aprovar o rebutjar una oportunitat pendent, amb el disseny del mockup. Mentre
// s'envia no es pot tancar ni tornar a confirmar; el resultat es mostra a la llista.
export default function ReviewDecisionDialog({ review, decision, onClose }: ReviewDecisionDialogProps) {
  const deciding = useModerationStore((state) => state.decidingId !== null);
  const decideReview = useModerationStore((state) => state.decideReview);
  const copy = COPY[decision];

  const confirm = async () => {
    if (deciding) return;
    await decideReview(review, decision);
    onClose();
  };

  return (
    <AlertDialog.Backdrop
      isOpen
      isDismissable={!deciding}
      isKeyboardDismissDisabled={deciding}
      onOpenChange={(open) => { if (!open && !deciding) onClose(); }}
    >
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-lg">
          <AlertDialog.CloseTrigger aria-label="Cerrar" isDisabled={deciding} />
          <AlertDialog.Header>
            <AlertDialog.Icon status="warning">
              <Icon name={copy.icon} size={20} className="stroke-2" />
            </AlertDialog.Icon>
            <AlertDialog.Heading className="text-xl font-bold">{copy.heading}</AlertDialog.Heading>
          </AlertDialog.Header>
          {/* El diàleg de react-aria no passa `aria-busy` al DOM: el porta el contingut que s'actualitza. */}
          <AlertDialog.Body className="flex flex-col gap-5" aria-busy={deciding}>
            <p className="text-muted wrap-break-word">{copy.question(review.title)}</p>
            <dl className="rounded-xl bg-muted/10 px-4 text-sm">
              <div className="flex items-center justify-between gap-4 border-b border-border py-3">
                <dt className="text-muted">Tipo de activo</dt>
                <dd className="text-right font-semibold text-foreground">{TYPE_LABELS[review.type]}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted">Entidad promotora</dt>
                <dd className="text-right font-semibold text-foreground wrap-break-word">{review.promoter_legal_name}</dd>
              </div>
            </dl>
          </AlertDialog.Body>
          <AlertDialog.Footer className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="tertiary"
              className="bg-warning-soft text-warning-soft-foreground hover:bg-warning-soft-hover"
              isDisabled={deciding}
              onPress={onClose}
            >
              Cancelar
            </Button>
            <Button className={PRIMARY} isDisabled={deciding} onPress={() => void confirm()}>
              {deciding && <Spinner size="sm" color="current" aria-hidden="true" />}
              {deciding ? copy.sending : copy.confirm}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
