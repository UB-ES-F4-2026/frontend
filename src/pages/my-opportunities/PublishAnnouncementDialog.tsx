import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, FieldError, Input, Label, Modal, Spinner, TextArea, TextField } from "@heroui/react";
import { useOpportunityStore } from "../../store/useOpportunityStore";
import {
  ANNOUNCEMENT_MESSAGE_MAX_LENGTH,
  ANNOUNCEMENT_TITLE_MAX_LENGTH,
  checkAnnouncement,
  type AnnouncementDraft,
  type AnnouncementErrors,
} from "./announcementForm";
import { ERROR_CLASS, FIELD_CLASS, LABEL_CLASS, PRIMARY } from "./create/formStyles";

interface PublishAnnouncementDialogProps {
  opportunity: { id: number; title: string };
  onClose: () => void;
  onPublished: () => void;
}

const EMPTY_DRAFT: AnnouncementDraft = { title: "", message: "" };

// «Publicar novedad» (US06.3): títol i missatge d'una novetat per als inversors de l'oportunitat.
// Es munta en obrir-lo, de manera que cada obertura comença amb el formulari buit.
export default function PublishAnnouncementDialog({ opportunity, onClose, onPublished }: PublishAnnouncementDialogProps) {
  const status = useOpportunityStore((state) => state.publishStatus);
  const details = useOpportunityStore((state) => state.publishDetails);
  const publishAnnouncement = useOpportunityStore((state) => state.publishAnnouncement);
  const resetPublication = useOpportunityStore((state) => state.resetPublication);

  const [draft, setDraft] = useState<AnnouncementDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<AnnouncementErrors>({});

  useEffect(() => {
    resetPublication();
    return () => resetPublication();
  }, [resetPublication]);

  const submitting = status === "loading";

  const change = (field: keyof AnnouncementDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  // Mentre es publica no es pot tancar: la novetat ja s'està enviant.
  const close = () => {
    if (!submitting) onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const result = checkAnnouncement(draft);
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    const created = await publishAnnouncement(opportunity.id, result.value);
    if (created) {
      onPublished();
      return;
    }
    // Un 422 es mostra sota el camp que ha rebutjat el backend. El text escrit es conserva sempre.
    setErrors(useOpportunityStore.getState().publishFieldErrors);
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
        <Modal.Dialog className="sm:max-w-xl">
          <Modal.Header>
            <Modal.Heading>Publicar novedad</Modal.Heading>
          </Modal.Header>
          <form noValidate onSubmit={(event) => void handleSubmit(event)} aria-label="Publicar novedad" aria-busy={submitting}>
            <Modal.Body className="flex flex-col gap-5">
              <TextField name="opportunity" isReadOnly className="flex flex-col gap-1.5">
                <Label className={LABEL_CLASS}>Oportunidad</Label>
                <Input
                  className="h-10 w-full min-w-0 rounded-xl border-0 bg-muted/15 px-4 font-semibold text-foreground shadow-none"
                  value={opportunity.title}
                />
              </TextField>

              <TextField name="title" validationBehavior="aria" isInvalid={!!errors.title} isRequired className="flex flex-col gap-1.5">
                <Label className={LABEL_CLASS}>Título</Label>
                <Input
                  autoFocus
                  className={`h-10 ${FIELD_CLASS}`}
                  maxLength={ANNOUNCEMENT_TITLE_MAX_LENGTH}
                  value={draft.title}
                  onChange={(event) => change("title", event.target.value)}
                />
                <FieldError className={ERROR_CLASS}>{errors.title}</FieldError>
              </TextField>

              <TextField name="message" validationBehavior="aria" isInvalid={!!errors.message} isRequired className="flex flex-col gap-1.5">
                <Label className={LABEL_CLASS}>Mensaje</Label>
                <TextArea
                  rows={4}
                  className={`py-2 ${FIELD_CLASS}`}
                  maxLength={ANNOUNCEMENT_MESSAGE_MAX_LENGTH}
                  value={draft.message}
                  onChange={(event) => change("message", event.target.value)}
                />
                <FieldError className={ERROR_CLASS}>{errors.message}</FieldError>
              </TextField>

              {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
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
            <Modal.Footer className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" isDisabled={submitting} onPress={close}>
                Cancelar
              </Button>
              <Button type="submit" className={PRIMARY} isDisabled={submitting}>
                {submitting && <Spinner size="sm" color="current" aria-hidden="true" />}
                {submitting ? "Publicando…" : "Publicar novedad"}
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
