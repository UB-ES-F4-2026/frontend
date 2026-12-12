import { AlertDialog, Button } from "@heroui/react";
import { PRIMARY } from "./formStyles";

interface DiscardDialogProps {
  isOpen: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
  heading?: string;
  description?: string;
  discardLabel?: string;
}

// Confirmació abans de sortir del formulari sense enviar-lo: no es desa res ni es reserva cap saldo.
// Segueix el disseny del mockup: text centrat, sense icona, i les dues accions de la mateixa mida.
export default function DiscardDialog({
  isOpen,
  onKeepEditing,
  onDiscard,
  heading = "¿Descartar la oportunidad?",
  description = "Se perderán los datos introducidos.",
  discardLabel = "Descartar",
}: DiscardDialogProps) {
  return (
    <AlertDialog.Backdrop isOpen={isOpen} onOpenChange={(open) => { if (!open) onKeepEditing(); }}>
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-md">
          <AlertDialog.Header className="items-center text-center">
            <AlertDialog.Heading className="text-lg font-semibold">{heading}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="text-center">
            <p>{description}</p>
          </AlertDialog.Body>
          <AlertDialog.Footer className="flex flex-col-reverse gap-3 sm:flex-row">
            <Button variant="outline" className="w-full sm:flex-1" onPress={onKeepEditing}>
              Seguir editando
            </Button>
            <Button className={`${PRIMARY} w-full sm:flex-1`} onPress={onDiscard}>
              {discardLabel}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
