import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Alert, Button, FieldError, Label, Modal, Spinner, TextField } from "@heroui/react";
import AmountInput from "../../components/AmountInput";
import { newIdempotencyKey } from "../../service/idempotency";
import { formatEuroCents } from "../../service/money";
import {
  DISTRIBUTION_ERRORS,
  useDistributionStore,
  type DistributionOutcome,
} from "../../store/useDistributionStore";
import type { PromoterOpportunity } from "../../store/useOpportunityStore";
import { useWalletStore } from "../../store/useWalletStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { PRIMARY } from "./create/formStyles";
import { checkDistributionAmount } from "./distributionAmount";

interface DistributeFundsDialogProps {
  opportunity: Pick<PromoterOpportunity, "id" | "title" | "investors_count">;
  onClose: () => void;
  // Un error pot voler dir que l'oportunitat ha canviat: en tancar, la pàgina torna a llegir la llista.
  onRefresh: () => void;
}

type Step = "amount" | "confirm" | "done";

const DEPOSIT_PATH = "/my-balance/deposit";
const BALANCE_PATH = "/my-balance";

const SECONDARY = "bg-warning/15 text-warning hover:bg-warning/25";
const LINK =
  "w-fit text-sm font-semibold text-warning underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-warning";

const investorsLabel = (count: number) => `${count} ${count === 1 ? "inversor" : "inversores"}`;

const CheckIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="size-5"
  >
    <path d="m5 12 4 4L19 6" />
  </svg>
);

const Tile = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0 rounded-xl bg-muted/10 px-4 py-3">
    <dt className="text-xs text-muted">{label}</dt>
    <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">{children}</dd>
  </div>
);

interface SummaryRowProps {
  label: string;
  highlighted?: boolean;
  // El títol pot ocupar diverses línies; una xifra no es parteix.
  isText?: boolean;
  children: ReactNode;
}

const SummaryRow = ({ label, highlighted = false, isText = false, children }: SummaryRowProps) => (
  <div className="flex items-baseline justify-between gap-4 px-4 py-3">
    <dt className="min-w-0 text-muted">{label}</dt>
    <dd
      className={`text-right font-semibold tabular-nums text-foreground ${isText ? "min-w-0 wrap-break-word" : "shrink-0 whitespace-nowrap"} ${highlighted ? "text-lg" : ""}`}
    >
      {children}
    </dd>
  </div>
);

// «Repartir fondos» (US08.1), amb el disseny del mockup: import, resum i resultat. Es munta en
// obrir-lo, de manera que cada obertura comença de zero i amb una clau d'idempotència nova.
export default function DistributeFundsDialog({ opportunity, onClose, onRefresh }: DistributeFundsDialogProps) {
  const navigate = useNavigate();
  const hintId = useId();

  const walletStatus = useWalletStore((state) => state.status);
  const balance = useWalletStore((state) => state.balance);
  const fetchBalance = useWalletStore((state) => state.fetchBalance);
  const clearBalance = useWalletStore((state) => state.clearBalance);

  const status = useDistributionStore((state) => state.status);
  const error = useDistributionStore((state) => state.error);
  const details = useDistributionStore((state) => state.details);
  const distribute = useDistributionStore((state) => state.distribute);
  const resetDistribution = useDistributionStore((state) => state.reset);

  const [step, setStep] = useState<Step>("amount");
  const [amountText, setAmountText] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);
  const [insufficientBalance, setInsufficientBalance] = useState(false);
  // Import del resum i la seva clau: es reutilitza per reintentar el mateix import, de manera que
  // el backend no reparteix dues vegades; un import diferent en porta una de nova.
  const [pending, setPending] = useState<{ cents: number; key: string } | null>(null);
  const [outcome, setOutcome] = useState<DistributionOutcome | null>(null);
  // Un intent ha fallat: l'oportunitat pot haver canviat, i en tancar es torna a llegir la llista.
  const [failedOnce, setFailedOnce] = useState(false);

  // Cada obertura llegeix el saldo actual; en tancar es descarta, com al diàleg d'aportació.
  useEffect(() => {
    resetDistribution();
    void fetchBalance();
    return () => {
      resetDistribution();
      clearBalance();
    };
  }, [fetchBalance, clearBalance, resetDistribution]);

  const submitting = status === "loading";
  const availableCents = walletStatus === "success" && balance ? balance.available_cents : null;
  // Errors en confirmar: amb saldo insuficient no es pot tornar a confirmar sense canviar l'import.
  const insufficientAtConfirm = status === "error" && error === "insufficient_balance";
  const failedAtConfirm =
    status === "error" && (error === "failed" || error === "key_reused" || error === "unconfirmed");
  // Sense resposta del backend: el repartiment pot haver-se fet. Reintentar-ho aquí, amb la mateixa
  // clau, no el repeteix; en tancar es perd la clau, i cal comprovar el saldo abans de tornar-hi.
  const unconfirmedAtConfirm = status === "error" && error === "unconfirmed";
  const confirmError = (insufficientAtConfirm || failedAtConfirm) && details !== "";

  // Cada vista comença amb el focus al seu lloc: el camp, «Volver» (també després d'un error) o
  // «Cerrar». `autoFocus` no n'hi ha prou: si el pas canvia per un clic virtual (Enter al camp,
  // que el navegador converteix en un clic a «Continuar», o un lector de pantalla), react-aria
  // l'ajorna i, mentrestant, el modal porta el focus perdut a la creu.
  const formRef = useRef<HTMLFormElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const view = step !== "confirm" ? step : submitting ? null : insufficientAtConfirm ? "insufficient" : "confirm";
  useLayoutEffect(() => {
    if (view === "amount") formRef.current?.querySelector("input")?.focus();
    else if (view === "confirm" || view === "insufficient") backRef.current?.focus();
    else if (view === "done") doneRef.current?.focus();
  }, [view]);

  const handleAmountChange = (text: string, reason: "input" | "blur") => {
    setAmountText(text);
    if (reason === "blur") return;
    setAmountError(null);
    setInsufficientBalance(false);
  };

  const handleContinue = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (availableCents === null) return;
    const result = checkDistributionAmount(amountText, availableCents);
    if ("error" in result) {
      setAmountError(result.error);
      setInsufficientBalance(result.insufficientBalance);
      return;
    }
    // La clau es genera en obrir el resum.
    setPending((current) =>
      current?.cents === result.cents ? current : { cents: result.cents, key: newIdempotencyKey() },
    );
    resetDistribution();
    setStep("confirm");
  };

  const handleConfirm = async () => {
    if (!pending || submitting) return;
    const result = await distribute(opportunity.id, pending.cents, pending.key);
    if (result) {
      setOutcome(result);
      setStep("done");
      return;
    }
    const kind = useDistributionStore.getState().error;
    if (kind === "failed" || kind === "key_reused" || kind === "unconfirmed") setFailedOnce(true);
    if (kind === "invalid_amount") {
      // L'import es corregeix al camp, amb l'error a sota.
      resetDistribution();
      setAmountError(DISTRIBUTION_ERRORS.invalid_amount);
      setInsufficientBalance(false);
      setStep("amount");
    } else if (kind === "key_reused") {
      // La clau ja s'havia fet servir amb un altre import: el reintent en porta una de nova.
      setPending({ cents: pending.cents, key: newIdempotencyKey() });
    }
  };

  // L'import es conserva per poder-lo corregir. Si el saldo no arribava i el saldo actualitzat
  // tampoc hi arriba, el camp ja ho indica, amb l'enllaç per ingressar fons.
  const handleBack = () => {
    if (submitting) return;
    if (insufficientAtConfirm && pending && (availableCents === null || pending.cents > availableCents)) {
      setAmountError(DISTRIBUTION_ERRORS.insufficient_balance);
      setInsufficientBalance(true);
    }
    resetDistribution();
    setStep("amount");
  };

  // Mentre es reparteix no es pot tancar: el repartiment ja s'està processant.
  const close = () => {
    if (submitting) return;
    if (failedOnce) onRefresh();
    onClose();
  };

  const investors = outcome?.investors_count ?? opportunity.investors_count;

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
        <Modal.Dialog className="sm:max-w-lg">
          {!submitting && <Modal.CloseTrigger aria-label="Cerrar diálogo" />}

          {step === "amount" && (
            <>
              <Modal.Header>
                <Modal.Icon className="bg-warning/15 text-warning">
                  <Icon name="distribute" size={20} />
                </Modal.Icon>
                <Modal.Heading>Repartir fondos</Modal.Heading>
                <p className="text-sm text-muted wrap-break-word">{opportunity.title}</p>
              </Modal.Header>
              <form ref={formRef} noValidate onSubmit={handleContinue} aria-label="Importe a repartir">
                <Modal.Body className="flex flex-col gap-5">
                  <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Tile label="Saldo disponible">
                      {availableCents !== null ? (
                        formatEuroCents(availableCents)
                      ) : walletStatus === "error" ? (
                        "No disponible"
                      ) : (
                        <span role="status" className="inline-flex items-center gap-2 text-sm font-normal">
                          <Spinner size="sm" color="current" aria-hidden="true" />
                          Cargando…
                        </span>
                      )}
                    </Tile>
                    <Tile label="Inversores que lo recibirán">{opportunity.investors_count}</Tile>
                  </dl>

                  {walletStatus === "error" && (
                    <div role="alert" className="flex flex-col items-start gap-2">
                      <Alert status="danger">
                        <Alert.Indicator />
                        <Alert.Content>
                          <Alert.Description>No se ha podido consultar tu saldo.</Alert.Description>
                        </Alert.Content>
                      </Alert>
                      <Button size="sm" variant="secondary" onPress={() => void fetchBalance()}>
                        Reintentar
                      </Button>
                    </div>
                  )}

                  <TextField
                    name="amount"
                    validationBehavior="aria"
                    isInvalid={amountError !== null}
                    isRequired
                    aria-describedby={amountError === null ? hintId : undefined}
                    className="flex flex-col gap-1.5"
                  >
                    <Label className="text-sm font-medium text-foreground">Importe a repartir</Label>
                    <div className="relative">
                      <AmountInput
                        placeholder="0,00"
                        className="pr-10"
                        value={amountText}
                        onValueChange={handleAmountChange}
                      />
                      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-muted">
                        €
                      </span>
                    </div>
                    <FieldError className="text-sm text-danger">{amountError}</FieldError>
                    {insufficientBalance && (
                      <Link to={DEPOSIT_PATH} className={LINK}>
                        Ingresar fondos en «Mi saldo» <span aria-hidden="true">→</span>
                      </Link>
                    )}
                    {/* Maqueta: amb un error, l'ajuda no es mostra. */}
                    {amountError === null && (
                      <p id={hintId} className="text-sm text-muted">
                        Se reparte de forma proporcional a lo que ha invertido cada inversor.
                      </p>
                    )}
                  </TextField>

                  <p className="flex gap-2 text-xs text-muted">
                    <Icon name="info" size={16} className="mt-px shrink-0" />
                    El importe puede ser inferior o superior al capital invertido. La plataforma no garantiza
                    ninguna rentabilidad.
                  </p>
                </Modal.Body>
                <Modal.Footer className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="secondary" className={SECONDARY} onPress={close}>
                    Cancelar
                  </Button>
                  <Button type="submit" className={PRIMARY} isDisabled={availableCents === null}>
                    Continuar
                  </Button>
                </Modal.Footer>
              </form>
            </>
          )}

          {step === "confirm" && pending && (
            <>
              <Modal.Header>
                <Modal.Icon className="bg-warning/15 text-warning">
                  <Icon name="distribute" size={20} />
                </Modal.Icon>
                <Modal.Heading>Confirma el reparto</Modal.Heading>
                <p className="text-sm text-muted wrap-break-word">
                  {confirmError ? opportunity.title : "Revisa los datos antes de confirmar. El reparto no se puede deshacer."}
                </p>
              </Modal.Header>
              {/* El diàleg de react-aria no passa `aria-busy` al DOM: el porta el contingut que s'actualitza. */}
              <Modal.Body className="flex flex-col gap-4" aria-busy={submitting}>
                {/* Una sessió caducada no té missatge: SessionManager ja porta al login. */}
                {confirmError && (
                  <div role="alert">
                    <Alert status="danger">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Description>{details}</Alert.Description>
                      </Alert.Content>
                    </Alert>
                  </div>
                )}
                <dl className="divide-y divide-border rounded-xl bg-muted/10 text-sm">
                  {!confirmError && (
                    <SummaryRow label="Oportunidad" isText>
                      {opportunity.title}
                    </SummaryRow>
                  )}
                  <SummaryRow label="Importe a repartir" highlighted>
                    {formatEuroCents(pending.cents)}
                  </SummaryRow>
                  <SummaryRow label="Inversores">{opportunity.investors_count}</SummaryRow>
                </dl>
                <p className="text-sm text-muted">
                  {insufficientAtConfirm
                    ? "No se ha hecho el reparto y no ha cambiado ningún saldo. Puedes indicar otro importe o ingresar fondos desde «Mi saldo»."
                    : unconfirmedAtConfirm
                      ? "No hemos podido confirmar si el reparto se ha realizado. Puedes reintentarlo aquí sin riesgo de repetirlo. Si cierras, comprueba tu saldo antes de volver a repartir."
                      : failedAtConfirm
                        ? "No se ha registrado ningún reparto ni ha cambiado ningún saldo."
                        : "El importe se descontará de tu saldo disponible y se abonará a cada inversor de forma proporcional a lo invertido. La parte que te corresponde como inversor volverá a tu saldo."}
                </p>
              </Modal.Body>
              <Modal.Footer className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                {insufficientAtConfirm ? (
                  <>
                    <Button variant="secondary" className={SECONDARY} onPress={() => navigate(BALANCE_PATH)}>
                      Ir a Mi saldo
                    </Button>
                    {/* El botó que s'ha premut ja no hi és: el focus va a l'acció per corregir l'import. */}
                    <Button ref={backRef} className={PRIMARY} onPress={handleBack}>
                      Volver
                    </Button>
                  </>
                ) : (
                  <>
                    {/* El repartiment no es pot desfer: el focus comença a l'acció que no reparteix. */}
                    <Button ref={backRef} variant="secondary" className={SECONDARY} isDisabled={submitting} onPress={handleBack}>
                      Volver
                    </Button>
                    <Button className={PRIMARY} isDisabled={submitting} onPress={() => void handleConfirm()}>
                      {submitting && <Spinner size="sm" color="current" aria-hidden="true" />}
                      {submitting ? "Repartiendo…" : "Confirmar reparto"}
                    </Button>
                  </>
                )}
              </Modal.Footer>
            </>
          )}

          {step === "done" && outcome && (
            <>
              <Modal.Header>
                <Modal.Icon className="bg-success/15 text-success">
                  <CheckIcon />
                </Modal.Icon>
                <Modal.Heading>Reparto realizado correctamente.</Modal.Heading>
                <p className="text-sm text-muted wrap-break-word">{opportunity.title}</p>
              </Modal.Header>
              <Modal.Body>
                <p role="status" className="text-sm leading-relaxed text-muted">
                  Has repartido <strong className="text-foreground">{formatEuroCents(outcome.amount_cents)}</strong> entre{" "}
                  <strong className="text-foreground">{investorsLabel(investors)}</strong>.
                  {outcome.available_cents !== null && (
                    <>
                      {" "}Tu saldo disponible ahora es de{" "}
                      <strong className="text-foreground">{formatEuroCents(outcome.available_cents)}</strong>
                      {outcome.promoter_share_cents > 0 ? (
                        <>
                          , incluidos los{" "}
                          <strong className="text-foreground">{formatEuroCents(outcome.promoter_share_cents)}</strong> que
                          te corresponden como inversor.
                        </>
                      ) : (
                        "."
                      )}
                    </>
                  )}
                </p>
              </Modal.Body>
              <Modal.Footer className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="secondary" className={SECONDARY} onPress={() => navigate(BALANCE_PATH)}>
                  Ver mi saldo
                </Button>
                <Button ref={doneRef} className={PRIMARY} onPress={close}>
                  Cerrar
                </Button>
              </Modal.Footer>
            </>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
