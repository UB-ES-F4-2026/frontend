import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Alert, Button, Spinner } from "@heroui/react";
import PromoterOnlyNotice from "../../../components/PromoterOnlyNotice";
import { useAuthStore } from "../../../store/useAuthStore";
import {
  EDIT_ERRORS,
  EDIT_FORBIDDEN,
  EDIT_NOT_FOUND,
  useOpportunityEditStore,
  type EditableOpportunity,
} from "../../../store/useOpportunityEditStore";
import { useWalletStore } from "../../../store/useWalletStore";
import type { FundingValues } from "../create/opportunityDraft";
import { EQUITY_TYPE, REAL_ESTATE_TYPE, type OpportunityTypeConfig } from "../create/opportunityTypes";
import OpportunityForm, { type OpportunityDrafts } from "../create/OpportunityForm";
import { buildChanges, toDrafts } from "./opportunityChanges";

// Un id de l'adreça que el backend pot reconèixer; null si no ho és.
const parseId = (value: string | undefined) => (value && /^[1-9]\d{0,15}$/.test(value) ? Number(value) : null);

// Marc de la pàgina mentre no es mostra el formulari: càrrega, error o oportunitat no editable.
const Frame = ({ children }: { children: ReactNode }) => (
  <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
    <div className="flex max-w-3xl flex-col items-start gap-6">
      <Link
        to="/my-opportunities"
        className="text-sm font-medium text-muted underline-offset-4 hover:text-foreground hover:underline"
      >
        <span aria-hidden="true">← </span>Volver a mis oportunidades
      </Link>
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Editar oportunidad</h1>
      {children}
    </div>
  </div>
);

const Notice = ({ status, children }: { status: "danger" | "warning"; children: ReactNode }) => (
  <div role="alert" className="w-full">
    <Alert status={status}>
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Description>{children}</Alert.Description>
      </Alert.Content>
    </Alert>
  </div>
);

// Editar una oportunitat pròpia (US06.2). El formulari és el de creació, omplert amb les dades
// actuals; només es pot obrir mentre l'oportunitat continua sent gestionable.
export default function EditOpportunityPage() {
  const id = parseId(useParams().id);
  const accountId = useAuthStore((state) => state.active_account?.id);
  const status = useOpportunityEditStore((state) => state.status);
  const details = useOpportunityEditStore((state) => state.details);
  const opportunity = useOpportunityEditStore((state) => state.opportunity);
  const fetchOpportunity = useOpportunityEditStore((state) => state.fetchOpportunity);
  const reset = useOpportunityEditStore((state) => state.reset);

  // Sempre les dades vigents: es tornen a demanar en obrir l'edició i en canviar de compte.
  useEffect(() => {
    if (id === null || accountId === undefined) return;
    void fetchOpportunity(id);
    return reset;
  }, [accountId, id, fetchOpportunity, reset]);

  if (id === null) return <Frame><Notice status="danger">{EDIT_NOT_FOUND}</Notice></Frame>;
  if (status === "error" && details === EDIT_FORBIDDEN) return <PromoterOnlyNotice />;

  if (status === "success" && opportunity?.id === id) {
    if (!opportunity.can_manage) return <Frame><Notice status="warning">{EDIT_ERRORS.not_manageable}</Notice></Frame>;
    return opportunity.type === "real_estate"
      ? <EditOpportunityForm key={opportunity.id} config={REAL_ESTATE_TYPE} opportunity={opportunity} />
      : <EditOpportunityForm key={opportunity.id} config={EQUITY_TYPE} opportunity={opportunity} />;
  }

  if (status === "not_found") return <Frame><Notice status="danger">{details}</Notice></Frame>;

  // Sense missatge (sessió caducada), SessionManager ja porta al login.
  if (status === "error") {
    return (
      <Frame>
        {details && (
          <>
            <Notice status="danger">{details}</Notice>
            <Button variant="secondary" onPress={() => void fetchOpportunity(id)}>Reintentar</Button>
          </>
        )}
      </Frame>
    );
  }

  return (
    <Frame>
      <div role="status" className="flex items-center gap-3 py-12 text-muted">
        <Spinner size="sm" color="current" aria-hidden="true" />
        Cargando la oportunidad…
      </div>
    </Frame>
  );
}

interface EditOpportunityFormProps<Data> {
  config: OpportunityTypeConfig<Data>;
  opportunity: EditableOpportunity;
}

function EditOpportunityForm<Data extends object>({ config, opportunity }: EditOpportunityFormProps<Data>) {
  const navigate = useNavigate();
  const [initial] = useState(() => toDrafts(config, opportunity));

  const fetchBalance = useWalletStore((state) => state.fetchBalance);
  const saveStatus = useOpportunityEditStore((state) => state.saveStatus);
  const saveDetails = useOpportunityEditStore((state) => state.saveDetails);
  const saveOpportunity = useOpportunityEditStore((state) => state.saveOpportunity);
  const resetSave = useOpportunityEditStore((state) => state.resetSave);

  // Mentre és gestionable no hi ha aportacions d'altres comptes: la resta del capital és de l'entitat.
  const reservedCents = opportunity.initial_contribution_cents ?? 0;
  const otherCommittedCents = Math.max(0, opportunity.committed_cents - reservedCents);

  const changesOf = (drafts: OpportunityDrafts<Data>, funding: FundingValues) =>
    buildChanges(config, initial, drafts, funding);

  const submit = async (drafts: OpportunityDrafts<Data>, funding: FundingValues) => {
    const changes = changesOf(drafts, funding);
    if (!changes) return;
    const saved = await saveOpportunity(opportunity.id, changes.update, changes.files);
    if (!saved) return;
    // Si ha canviat l'aportació inicial, el saldo també: la propera consulta ha de ser la nova.
    if ("initial_contribution_cents" in changes.update) void fetchBalance();
    navigate("/my-opportunities", { state: { editedOpportunity: true } });
  };

  return (
    <OpportunityForm
      config={config}
      mode="edit"
      initial={initial}
      reservedCents={reservedCents}
      otherCommittedCents={otherCommittedCents}
      status={saveStatus}
      details={saveDetails}
      hasChanges={(drafts, funding) => changesOf(drafts, funding) !== null}
      onSubmit={(drafts, funding) => void submit(drafts, funding)}
      onResetStatus={resetSave}
    />
  );
}
