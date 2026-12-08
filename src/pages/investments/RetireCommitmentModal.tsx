import { useEffect } from "react";
import { Alert, Button, Modal, Spinner } from "@heroui/react";
import { formatEuroCents } from "../../service/money";
import { RETIRE_NOT_ALLOWED, useInvestmentStore, type Investment } from "../../store/useInvestmentStore";

interface RetireCommitmentModalProps {
  investment: Investment;
  onClose: () => void;
  // L'aportació s'ha retirat: la llista, el resum i el saldo ja estan actualitzats.
  onRetired: (investment: Investment) => void;
}

const PRIMARY = "bg-warning text-warning-foreground hover:bg-warning/90";

// Confirmació de la retirada d'una aportació (US03.2). Retira l'aportació sencera.
export default function RetireCommitmentModal({ investment, onClose, onRetired }: RetireCommitmentModalProps) {
  const status = useInvestmentStore((state) => state.retireStatus);
  const details = useInvestmentStore((state) => state.retireDetails);
  const retireCommitment = useInvestmentStore((state) => state.retireCommitment);
  const resetRetirement = useInvestmentStore((state) => state.resetRetirement);

  // Cada diàleg comença sense l'error d'un intent anterior i, en tancar-se, no en deixa cap.
  useEffect(() => {
    resetRetirement();
    return resetRetirement;
  }, [resetRetirement]);

  const submitting = status === "loading";
  // Tornar a confirmar no ho resol: el backend ja ha dit que aquesta aportació no es pot retirar.
  const blocked = status === "error" && details === RETIRE_NOT_ALLOWED;

  const handleConfirm = async () => {
    if (await retireCommitment(investment)) onRetired(investment);
  };

  const close = () => {
    if (!submitting) onClose();
  };

  return (
    <Modal.Backdrop
      isOpen
      isDismissable={!submitting}
      isKeyboardDismissDisabled={submitting}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Modal.Container>
        <Modal.Dialog className="sm:max-w-lg" aria-busy={submitting}>
          {/* Mentre es processa no es pot tancar: la retirada ja s'està fent. */}
          {!submitting && <Modal.CloseTrigger aria-label="Cerrar diálogo" />}
          <Modal.Header>
            <Modal.Heading>Retirar compromiso</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4">
            <dl className="flex flex-col gap-3 text-sm">
              <div>
                <dt className="font-semibold text-foreground">Oportunidad</dt>
                <dd className="text-muted wrap-break-word">{investment.opportunity.title}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Importe comprometido</dt>
                <dd className="tabular-nums text-muted">{formatEuroCents(investment.amount_cents)}</dd>
              </div>
            </dl>
            <p className="text-sm text-foreground">
              El importe volverá a tu saldo disponible y dejarás de participar en esta inversión.
            </p>

            {/* Una sessió caducada no té missatge: SessionManager ja porta al login. */}
            {status === "error" && details && (
              <div role="alert">
                <Alert status="danger">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Description>{details}</Alert.Description>
                  </Alert.Content>
                </Alert>
              </div>
            )}
          </Modal.Body>
          <Modal.Footer className="flex flex-col-reverse gap-3 sm:flex-row">
            <Button variant="outline" className="w-full sm:flex-1" isDisabled={submitting} onPress={close}>
              Cancelar
            </Button>
            <Button
              className={`${PRIMARY} w-full sm:flex-1`}
              isDisabled={submitting || blocked}
              onPress={() => void handleConfirm()}
            >
              {submitting && <Spinner size="sm" color="current" aria-hidden="true" />}
              Confirmar retirada
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
