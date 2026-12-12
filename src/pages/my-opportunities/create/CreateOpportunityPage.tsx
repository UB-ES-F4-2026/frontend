import { useState } from "react";
import { useNavigate } from "react-router";
import { useOpportunityStore, type OpportunityType } from "../../../store/useOpportunityStore";
import { useWalletStore } from "../../../store/useWalletStore";
import type { CreatedOpportunityNotice } from "../createdOpportunity";
import { buildMetadata, EMPTY_FUNDING, EMPTY_GENERAL, isNewImage, type FundingValues } from "./opportunityDraft";
import { EQUITY_TYPE, REAL_ESTATE_TYPE, type OpportunityTypeConfig } from "./opportunityTypes";
import OpportunityForm, { type OpportunityDrafts } from "./OpportunityForm";

interface CreateOpportunityPageProps {
  type: OpportunityType;
}

interface CreateOpportunityFormProps<Data> {
  config: OpportunityTypeConfig<Data>;
}

// Cada tipus aporta el pas intermedi amb les seves pròpies dades.
export default function CreateOpportunityPage({ type }: CreateOpportunityPageProps) {
  return type === "real_estate"
    ? <CreateOpportunityForm config={REAL_ESTATE_TYPE} />
    : <CreateOpportunityForm config={EQUITY_TYPE} />;
}

// Creació d'una oportunitat (US06.1 i US06.1.2): el formulari comença buit i, en enviar-lo, queda
// pendent de revisió.
function CreateOpportunityForm<Data extends object>({ config }: CreateOpportunityFormProps<Data>) {
  const navigate = useNavigate();
  const [initial] = useState<OpportunityDrafts<Data>>(() => ({
    general: EMPTY_GENERAL,
    specific: config.step.initial,
    funding: EMPTY_FUNDING,
  }));

  const fetchBalance = useWalletStore((state) => state.fetchBalance);
  const createStatus = useOpportunityStore((state) => state.createStatus);
  const createDetails = useOpportunityStore((state) => state.createDetails);
  const createOpportunity = useOpportunityStore((state) => state.createOpportunity);
  const resetCreation = useOpportunityStore((state) => state.resetCreation);

  const submit = async ({ general, specific }: OpportunityDrafts<Data>, funding: FundingValues) => {
    const metadata = buildMetadata(config.type, general, funding, config.step.toPayload(specific));
    // En crear, totes les imatges són fitxers triats ara.
    const created = await createOpportunity(metadata, general.images.filter(isNewImage));
    if (!created) return;
    // L'aportació inicial s'ha reservat del saldo: la propera consulta ha de ser la nova.
    void fetchBalance();
    const notice: CreatedOpportunityNotice = {
      title: metadata.title,
      initialContributionCents: metadata.initial_contribution_cents,
    };
    navigate("/my-opportunities", { state: { createdOpportunity: notice } });
  };

  return (
    <OpportunityForm
      config={config}
      mode="create"
      initial={initial}
      status={createStatus}
      details={createDetails}
      onSubmit={(drafts, funding) => void submit(drafts, funding)}
      onResetStatus={resetCreation}
    />
  );
}
