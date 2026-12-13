import { useState } from "react";
import { AlertDialog, Button, Checkbox, Label, Spinner } from "@heroui/react";
import { useModerationStore, type PendingAcquisition } from "../../store/useModerationStore";

interface CompleteAcquisitionDialogProps {
  acquisition: PendingAcquisition;
  onClose: () => void;
}

const PRIMARY = "bg-warning text-warning-foreground hover:bg-warning/90";

// Procediment de compleció acordat (backend #148): el moderador confirma que l'operació externa ja
// s'ha completat. Cal marcar-ho explícitament: l'acció consumeix els saldos reservats i no es desfà.
export default function CompleteAcquisitionDialog({ acquisition, onClose }: CompleteAcquisitionDialogProps) {
  const [confirmed, setConfirmed] = useState(false);
  const completing = useModerationStore((state) => state.completingId !== null);
  const completeAcquisition = useModerationStore((state) => state.completeAcquisition);

  const confirm = async () => {
    if (!confirmed || completing) return;
    await completeAcquisition(acquisition.id);
    // El resultat (correcte o error) es mostra a la llista.
    onClose();
  };

  return (
    <AlertDialog.Backdrop
      isOpen
      // Mentre es completa no es pot tancar: el procés ja s'ha enviat.
      isDismissable={!completing}
      isKeyboardDismissDisabled={completing}
      onOpenChange={(open) => { if (!open && !completing) onClose(); }}
    >
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-lg">
          <AlertDialog.Header>
            <AlertDialog.Heading>Completar adquisición</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="flex flex-col gap-4 text-sm text-foreground">
            <p>
              Confirma que la operación externa de <strong>«{acquisition.title}»</strong> ya se ha completado.
            </p>
            <p className="text-muted">
              El importe aportado por cada inversor se descontará de su saldo reservado y las inversiones quedarán
              registradas como completadas. Esta acción no se puede deshacer.
            </p>
            <Checkbox name="external_operation_confirmed" isSelected={confirmed} isDisabled={completing} onChange={setConfirmed}>
              <Checkbox.Content className="items-start gap-3">
                <Checkbox.Control className="mt-0.5 size-4 shrink-0 border border-foreground/40">
                  <Checkbox.Indicator className={confirmed ? undefined : "invisible"}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-full">
                      <path d="m5 12 4 4L19 6" />
                    </svg>
                  </Checkbox.Indicator>
                </Checkbox.Control>
                <Label className="text-sm text-foreground">He verificado que la operación externa se ha completado.</Label>
              </Checkbox.Content>
            </Checkbox>
          </AlertDialog.Body>
          <AlertDialog.Footer className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" isDisabled={completing} onPress={onClose}>Cancelar</Button>
            <Button className={PRIMARY} isDisabled={!confirmed || completing} onPress={() => void confirm()}>
              {completing && <Spinner size="sm" color="current" aria-hidden="true" />}
              {completing ? "Completando…" : "Confirmar adquisición"}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
