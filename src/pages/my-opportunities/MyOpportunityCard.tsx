import { Link } from "react-router";
import { Button, buttonVariants } from "@heroui/react";
import type { PromoterOpportunity } from "../../store/useOpportunityStore";
import Icon from "../opportunities/common/OpportunityIcon";
import OpportunityProgress from "../opportunities/common/OpportunityProgress";
import { originState } from "../opportunities/common/opportunityOrigin";
import { detailPath, formatShortDate, TYPE_LABELS } from "../opportunities/common/opportunityStatus";
import { PRIMARY } from "./create/formStyles";
import DistributionHistory from "./DistributionHistory";
import { distributeButtonId, opportunityTitleId, publicationLabel } from "./myOpportunitiesFormat";

// Una oportunitat de l'entitat: títol (enllaç al detall si és pública), tipus, data, estat,
// progrés del finançament, nombre d'inversors i data límit (o la de l'adquisició, si s'ha completat).
// Amb l'adquisició completada, «Repartir fondos» (US08.1); si encara és gestionable (US06.2),
// «Editar» i «Cancelar oportunidad». Amb l'adquisició completada, a sota, els repartiments fets (US08.2).
interface MyOpportunityCardProps {
  opportunity: PromoterOpportunity;
  onPublishAnnouncement?: (opportunity: PromoterOpportunity) => void;
  // Obre el diàleg del repartiment; la pàgina en fa la petició.
  onDistribute?: (opportunity: PromoterOpportunity) => void;
  // Obre la confirmació de la cancel·lació; la pàgina en fa la petició.
  onCancel: (opportunity: PromoterOpportunity) => void;
}

export default function MyOpportunityCard({ opportunity, onCancel, onPublishAnnouncement, onDistribute }: MyOpportunityCardProps) {
  const titleId = opportunityTitleId(opportunity.id);
  const acquiredAt = opportunity.acquisition_completed_at;
  return (
    <article
      aria-labelledby={titleId}
      className="grid grid-cols-1 gap-5 rounded-2xl border border-border bg-background p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <h3 id={titleId} className="text-lg font-semibold text-foreground wrap-break-word">
          {opportunity.is_public ? (
            <Link to={detailPath(opportunity)} state={originState("/my-opportunities")} className="underline underline-offset-4 hover:text-warning">
              {opportunity.title}
            </Link>
          ) : (
            // Les pendents de revisió encara no tenen detall públic.
            opportunity.title
          )}
        </h3>
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <span className="rounded-md bg-muted/15 px-2 py-0.5 text-xs font-semibold text-foreground">
            {TYPE_LABELS[opportunity.type]}
          </span>
          <span>{publicationLabel(opportunity)}</span>
        </div>
      </div>

      <OpportunityProgress
        status={opportunity.funding_status}
        committedCents={opportunity.committed_cents}
        targetCents={opportunity.target_amount_cents}
        statusLabel={acquiredAt ? "Adquisición completada" : undefined}
      />

      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-4 text-sm lg:gap-x-10">
          <div>
            <dt className="text-xs text-muted">Inversores</dt>
            <dd className="text-lg font-semibold tabular-nums text-foreground">{opportunity.investors_count}</dd>
          </div>
          {/* Amb l'adquisició completada, la data límit ja no diu res: es mostra quan es va completar. */}
          <div>
            <dt className="text-xs text-muted">{acquiredAt ? "Adquisición completada" : "Fecha límite"}</dt>
            <dd className="text-lg font-semibold text-foreground">{formatShortDate(acquiredAt ?? opportunity.deadline)}</dd>
          </div>
        </dl>
        {/* Accions de l'oportunitat, sota els inversors i la data límit. El backend decideix quan es
            pot repartir: amb l'adquisició completada. */}
        {opportunity.can_distribute && onDistribute && (
          <Button
            id={distributeButtonId(opportunity.id)}
            size="sm"
            aria-describedby={titleId}
            className={`${PRIMARY} w-full lg:w-auto`}
            onPress={() => onDistribute(opportunity)}
          >
            <Icon name="download" size={16} />
            Repartir fondos
          </Button>
        )}
        {opportunity.can_publish_announcements && onPublishAnnouncement && (
          <Button
            variant="outline"
            size="sm"
            className="w-full lg:w-auto"
            aria-label={`Publicar novedad en ${opportunity.title}`}
            onPress={() => onPublishAnnouncement(opportunity)}
          >
            Publicar novedad
          </Button>
        )}

        {/* El backend decideix si és gestionable: les aportacions d'altres comptes la bloquegen.
            Cada targeta té les seves accions: el títol diu a quina oportunitat s'apliquen. */}
        {opportunity.can_manage && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              to={`/my-opportunities/${opportunity.id}/edit`}
              aria-describedby={titleId}
              className={`${buttonVariants({ variant: "outline", size: "sm" })} w-full sm:w-auto`}
            >
              Editar
            </Link>
            <Button
              variant="outline"
              size="sm"
              aria-describedby={titleId}
              className="w-full sm:w-auto"
              onPress={() => onCancel(opportunity)}
            >
              Cancelar oportunidad
            </Button>
          </div>
        )}
      </div>

      {acquiredAt && <DistributionHistory opportunityId={opportunity.id} />}
    </article>
  );
}
