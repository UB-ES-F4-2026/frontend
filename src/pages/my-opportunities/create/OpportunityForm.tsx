import HistoryLeaveGuard from "../../../components/HistoryLeaveGuard";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { Alert, Button, Card, Spinner } from "@heroui/react";
import type { RequestStatus } from "../../../service/api";
import { parseEuroAmount } from "../../../service/money";
import { useWalletStore } from "../../../store/useWalletStore";
import { useLeaveGuard } from "../../../hooks/useLeaveGuard";
import {
  validateFunding,
  validateGeneral,
  type FundingDraft,
  type FundingErrors,
  type FundingField,
  type FundingValues,
  type GeneralDraft,
  type GeneralErrors,
} from "./opportunityDraft";
import type { OpportunityTypeConfig, TypeStepErrors } from "./opportunityTypes";
import StepIndicator from "./StepIndicator";
import GeneralInfoStep from "./GeneralInfoStep";
import FundingStep from "./FundingStep";
import ReviewStep from "./ReviewStep";
import DiscardDialog from "./DiscardDialog";
import { PRIMARY } from "./formStyles";

// Els tres grups de camps del formulari, tal com s'escriuen.
export interface OpportunityDrafts<Data> {
  general: GeneralDraft;
  specific: Data;
  funding: FundingDraft;
}

export type OpportunityFormMode = "create" | "edit";

interface OpportunityFormProps<Data> {
  config: OpportunityTypeConfig<Data>;
  mode: OpportunityFormMode;
  // Buits en crear; les dades actuals de l'oportunitat en editar.
  initial: OpportunityDrafts<Data>;
  // En editar: l'aportació inicial vigent i la resta del capital que l'entitat hi té compromès.
  reservedCents?: number;
  otherCommittedCents?: number;
  // Estat de l'enviament, del store que fa la petició.
  status: "idle" | RequestStatus;
  details: string;
  // En editar: si les dades validades canvien alguna cosa. Sense canvis no hi ha res a desar.
  hasChanges?: (drafts: OpportunityDrafts<Data>, funding: FundingValues) => boolean;
  onSubmit: (drafts: OpportunityDrafts<Data>, funding: FundingValues) => void;
  // Treu l'error d'un enviament anterior.
  onResetStatus: () => void;
}

const TEXTS = {
  create: {
    subtitle: "La oportunidad se enviará a revisión y se publicará cuando sea aprobada.",
    submit: "Enviar a revisión",
    submitting: "Enviando…",
    balanceLabel: "Saldo disponible tras el envío",
    initialHelp: "Se reservará de tu saldo al enviar la oportunidad. Debe estar entre la aportación mínima y el objetivo.",
    discardHeading: "¿Descartar la oportunidad?",
    discardDescription: "Se perderán los datos introducidos.",
    discardLabel: "Descartar",
  },
  edit: {
    subtitle: null,
    submit: "Guardar cambios",
    submitting: "Guardando…",
    balanceLabel: "Saldo disponible tras guardar",
    initialHelp:
      "Si la cambias, la diferencia se reservará de tu saldo o volverá a él al guardar. Debe estar entre la aportación mínima y el objetivo.",
    discardHeading: "¿Descartar los cambios?",
    discardDescription: "Los cambios que has realizado no se guardarán.",
    discardLabel: "Descartar cambios",
  },
} as const;

const GENERAL_STEP = 0;
const TYPE_STEP = 1;
const FUNDING_STEP = 2;
const REVIEW_STEP = 3;

const hasErrors = (errors: Partial<Record<string, string>>) => Object.values(errors).some(Boolean);

// Camps que tenen un valor diferent entre dues versions de les dades del pas propi del tipus.
const changedFields = (before: object, after: object) =>
  Object.keys(after).filter(
    (key) => (before as Record<string, unknown>)[key] !== (after as Record<string, unknown>)[key],
  );

// Si els camps tenen el mateix text que en obrir el formulari, amb les mateixes imatges en el mateix ordre.
const sameDrafts = <Data,>(a: OpportunityDrafts<Data>, b: OpportunityDrafts<Data>) => {
  const { images: imagesA, ...generalA } = a.general;
  const { images: imagesB, ...generalB } = b.general;
  return (
    JSON.stringify([generalA, a.specific, a.funding]) === JSON.stringify([generalB, b.specific, b.funding]) &&
    imagesA.length === imagesB.length &&
    imagesA.every((image, index) => image === imagesB[index])
  );
};

// Formulari en quatre passos per crear una oportunitat (US06.1 i US06.1.2) o editar-la (US06.2).
// Les dades viuen aquí, de manera que tornar enrere o «Editar» des de la revisió no en perd cap.
export default function OpportunityForm<Data extends object>({
  config,
  mode,
  initial,
  reservedCents = 0,
  otherCommittedCents = 0,
  status,
  details,
  hasChanges,
  onSubmit,
  onResetStatus,
}: OpportunityFormProps<Data>) {
  const TypeForm = config.step.Form;
  const texts = TEXTS[mode];
  const steps = ["Información general", config.step.label, "Financiación", "Revisión"];
  const navigate = useNavigate();
  const headingId = useId();
  const hintId = useId();

  const [step, setStep] = useState(GENERAL_STEP);
  const [general, setGeneral] = useState(initial.general);
  const [generalErrors, setGeneralErrors] = useState<GeneralErrors>({});
  const [specific, setSpecific] = useState(initial.specific);
  const [specificErrors, setSpecificErrors] = useState<TypeStepErrors>({});
  const [funding, setFunding] = useState(initial.funding);
  const [fundingErrors, setFundingErrors] = useState<FundingErrors>({});
  // Condicions validades en continuar des de «Financiación»; són les que es resumeixen i s'envien.
  const [fundingValues, setFundingValues] = useState<FundingValues | null>(null);
  const [declared, setDeclared] = useState(false);
  // On s'anava quan s'ha demanat confirmació per descartar; null amb el diàleg tancat.
  const [leavingTo, setLeavingTo] = useState<string | null>(null);

  const balance = useWalletStore((state) => state.balance);
  const walletStatus = useWalletStore((state) => state.status);
  const fetchBalance = useWalletStore((state) => state.fetchBalance);

  const availableCents = balance?.available_cents ?? null;
  // Objectiu tal com està escrit ara, per actualitzar les files que en depenen mentre s'escriu.
  const typedTarget = parseEuroAmount(funding.target);
  const typedTargetCents = "cents" in typedTarget && typedTarget.cents > 0 ? typedTarget.cents : null;
  const submitting = status === "loading";
  const drafts: OpportunityDrafts<Data> = { general, specific, funding };
  // En editar, sense cap canvi no hi ha res a desar.
  const unchanged =
    mode === "edit" && step === REVIEW_STEP && fundingValues !== null && hasChanges !== undefined &&
    !hasChanges(drafts, fundingValues);
  const canSubmit = (mode === "create" ? declared : !unchanged) && !submitting;
  const edited = !sameDrafts(initial, drafts);

  // En editar amb canvis, sortir per un enllaç (capçalera, pestanyes de «Mi espacio»…) també
  // demana confirmació. Mentre es desa no: els canvis no es perden.
  useLeaveGuard(mode === "edit" && edited && !submitting, setLeavingTo);

  // Cada formulari comença sense l'error d'un enviament anterior.
  useEffect(() => {
    onResetStatus();
    return onResetStatus;
  }, [onResetStatus]);

  // El saldo es consulta en arribar a «Financiación», perquè sigui el vigent en validar l'aportació.
  useEffect(() => {
    if (step === FUNDING_STEP) void fetchBalance();
  }, [step, fetchBalance]);

  // En canviar de pas, el focus va al títol del pas nou (no en carregar la pàgina).
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  const goTo = (next: number) => {
    onResetStatus();
    setStep(next);
  };

  const updateGeneral = (patch: Partial<GeneralDraft>) => {
    setGeneral((current) => ({ ...current, ...patch }));
    setGeneralErrors((current) => {
      const next = { ...current };
      for (const field of Object.keys(patch) as (keyof GeneralDraft)[]) delete next[field];
      return next;
    });
  };

  const updateFunding = (field: FundingField, text: string, keepError = false) => {
    setFunding((current) => ({ ...current, [field]: text }));
    if (!keepError) setFundingErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleContinue = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === GENERAL_STEP) {
      const errors = validateGeneral(general);
      setGeneralErrors(errors);
      if (hasErrors(errors)) return;
    } else if (step === TYPE_STEP) {
      const errors = config.step.validate(specific);
      setSpecificErrors(errors);
      if (hasErrors(errors)) return;
    } else if (step === FUNDING_STEP) {
      const result = validateFunding(funding, availableCents, undefined, { reservedCents, otherCommittedCents });
      if ("errors" in result) {
        setFundingErrors(result.errors);
        return;
      }
      setFundingErrors({});
      setFundingValues(result.values);
    } else {
      if (canSubmit && fundingValues) onSubmit(drafts, fundingValues);
      return;
    }
    goTo(step + 1);
  };

  // En editar, si no s'ha canviat res, es pot sortir sense confirmar: no hi ha res a perdre.
  const askDiscard = () => {
    if (mode === "edit" && !edited) navigate("/my-opportunities");
    else setLeavingTo("/my-opportunities");
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex max-w-3xl flex-col gap-6">
        <button
          type="button"
          className="w-fit text-sm font-medium text-muted underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
          disabled={submitting}
          onClick={askDiscard}
        >
          <span aria-hidden="true">← </span>Volver a mis oportunidades
        </button>

        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            {mode === "edit" ? config.editTitle : config.title}
          </h1>
          {texts.subtitle && <p className="mt-2 text-muted">{texts.subtitle}</p>}
        </div>

        <StepIndicator steps={steps} current={step} />

        <Card className="gap-0 p-5 shadow-sm sm:p-7">
          <form
            noValidate
            onSubmit={handleContinue}
            aria-labelledby={headingId}
            aria-busy={submitting}
            className="flex flex-col gap-5"
          >
            <h2 id={headingId} ref={heading} tabIndex={-1} className="text-xl font-semibold text-foreground outline-none">
              {steps[step]}
            </h2>

            {step === GENERAL_STEP && (
              <GeneralInfoStep value={general} errors={generalErrors} onChange={updateGeneral} />
            )}

            {step === TYPE_STEP && (
              <TypeForm
                value={specific}
                errors={specificErrors}
                onChange={(value) => {
                  setSpecificErrors((current) => {
                    const next = { ...current };
                    for (const field of changedFields(specific, value)) delete next[field];
                    return next;
                  });
                  setSpecific(value);
                }}
              />
            )}

            {step === FUNDING_STEP && (
              <FundingStep
                value={funding}
                errors={fundingErrors}
                onChange={updateFunding}
                availableCents={availableCents}
                balanceFailed={walletStatus === "error"}
                onRetryBalance={() => void fetchBalance()}
                extraRows={config.step.fundingSummary?.(specific, typedTargetCents)}
                initialHelp={texts.initialHelp}
              />
            )}

            {step === REVIEW_STEP && fundingValues && (
              <ReviewStep
                general={general}
                typeLabel={config.step.label}
                typeRows={config.step.summary(specific)}
                fundingRows={config.step.fundingSummary?.(specific, fundingValues.targetCents) ?? []}
                funding={fundingValues}
                // L'aportació inicial vigent torna al saldo si es redueix o es treu.
                availableCents={availableCents === null ? null : availableCents + reservedCents}
                balanceLabel={texts.balanceLabel}
                declared={declared}
                onDeclaredChange={mode === "create" ? setDeclared : undefined}
                onEdit={goTo}
                isDisabled={submitting}
              />
            )}

            {step === REVIEW_STEP && status === "error" && details && (
              <div role="alert">
                <Alert status="danger">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Description>{details}</Alert.Description>
                  </Alert.Content>
                </Alert>
              </div>
            )}

            {unchanged && (
              <p id={hintId} className="text-sm text-muted">No has realizado ningún cambio.</p>
            )}

            {/* Totes les accions a la dreta; en mòbil s'apilen amb la principal a dalt. */}
            <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
              <Button variant="outline" className="w-full sm:w-auto" isDisabled={submitting} onPress={askDiscard}>
                Cancelar
              </Button>
              {step > GENERAL_STEP && (
                <Button variant="secondary" className="w-full sm:w-auto" isDisabled={submitting} onPress={() => goTo(step - 1)}>
                  Volver
                </Button>
              )}
              <Button
                type="submit"
                className={`${PRIMARY} w-full sm:w-auto`}
                aria-describedby={unchanged ? hintId : undefined}
                // El saldo s'ha de conèixer per validar l'aportació inicial.
                isDisabled={step === REVIEW_STEP ? !canSubmit : step === FUNDING_STEP && walletStatus === "loading"}
              >
                {step !== REVIEW_STEP ? (
                  "Continuar"
                ) : submitting ? (
                  <>
                    <Spinner size="sm" color="current" aria-hidden="true" />
                    {texts.submitting}
                  </>
                ) : (
                  texts.submit
                )}
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <HistoryLeaveGuard active={mode === "edit" && edited && !submitting} />
      <DiscardDialog
        isOpen={leavingTo !== null}
        onKeepEditing={() => setLeavingTo(null)}
        onDiscard={() => { if (leavingTo !== null) navigate(leavingTo); }}
        heading={texts.discardHeading}
        description={texts.discardDescription}
        discardLabel={texts.discardLabel}
      />
    </div>
  );
}
