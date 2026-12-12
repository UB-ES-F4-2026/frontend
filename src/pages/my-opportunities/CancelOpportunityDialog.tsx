import { Alert, AlertDialog, Button, Spinner } from "@heroui/react";
import { EDIT_ERRORS, useOpportunityEditStore } from "../../store/useOpportunityEditStore";
import type { PromoterOpportunity } from "../../store/useOpportunityStore";
import { PRIMARY } from "./create/formStyles";

interface CancelOpportunityDialogProps {
  isOpen: boolean;
  // L'oportunitat que es vol cancel·lar. Es conserva en tancar, perquè l'animació no la buidi.
  opportunity: PromoterOpportunity | null;
  // «Volver», Escape o clic fora: no es cancel·la res.
  onClose: () => void;
  onCancelled: (opportunity: PromoterOpportunity) => void;
}

// Confirmació de la cancel·lació (US06.2), amb el disseny del mockup: text centrat i les dues
// accions de la mateixa mida. Mentre s'envia no es pot tancar ni tornar a confirmar.
export default function CancelOpportunityDialog({ isOpen, opportunity, onClose, onCancelled }: CancelOpportunityDialogProps) {
  const status = useOpportunityEditStore((state) => state.cancelStatus);
  const details = useOpportunityEditStore((state) => state.cancelDetails);
  const cancelOpportunity = useOpportunityEditStore((state) => state.cancelOpportunity);

  const cancelling = status === "loading";
  // Ja no es pot cancel·lar: tornar-ho a provar no serviria de res.
  const blocked = status === "error" && details === EDIT_ERRORS.not_manageable;

  const confirm = async () => {
    if (!opportunity || cancelling || blocked) return;
    if (await cancelOpportunity(opportunity.id)) onCancelled(opportunity);
  };

  return (
    <AlertDialog.Backdrop
      isOpen={isOpen && opportunity !== null}
      isDismissable={!cancelling}
      isKeyboardDismissDisabled={cancelling}
      onOpenChange={(open) => { if (!open && !cancelling) onClose(); }}
    >
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-md">
          <AlertDialog.Header className="items-center text-center">
            <AlertDialog.Heading className="text-xl font-bold">Cancelar oportunidad</AlertDialog.Heading>
          </AlertDialog.Header>
          {/* El diàleg de react-aria no passa `aria-busy` al DOM: el porta el contingut que s'actualitza. */}
          <AlertDialog.Body className="flex flex-col gap-3 text-center" aria-busy={cancelling}>
            <p className="text-base font-semibold text-foreground wrap-break-word">{opportunity?.title}</p>
            <p className="text-foreground">¿Seguro que quieres cancelar esta oportunidad?</p>
            {/* Mentre és gestionable, tot el capital compromès és de l'entitat. */}
            {(opportunity?.committed_cents ?? 0) > 0 && (
              <p className="text-sm text-muted">El importe comprometido volverá a tu saldo disponible.</p>
            )}
            {status === "error" && details && (
              <div role="alert" className="text-left">
                <Alert status="danger">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Description>{details}</Alert.Description>
                  </Alert.Content>
                </Alert>
              </div>
            )}
          </AlertDialog.Body>
          <AlertDialog.Footer className="flex flex-col-reverse gap-3 sm:flex-row">
            {/* Gris amb text fosc, com al mockup (`secondary` pinta el text amb el color d'accent). */}
            <Button variant="tertiary" className="w-full sm:flex-1" isDisabled={cancelling} onPress={onClose}>
              Volver
            </Button>
            <Button
              className={`${PRIMARY} w-full sm:flex-1`}
              isDisabled={cancelling || blocked}
              onPress={() => void confirm()}
            >
              {cancelling && <Spinner size="sm" color="current" aria-hidden="true" />}
              {cancelling ? "Cancelando…" : "Confirmar cancelación"}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
