import { Card } from "@heroui/react";
import { Opportunity } from "../../../store/useOpportunityStore";
import { useNavigate } from "react-router";
import { useAuthStore } from "../../../store/useAuthStore";
import { useState } from "react";
import LoginToViewDetailModal from "../dialogs/LoginToViewDetailModal";
import SaveOpportunityButton from "./SaveOpportunityButton";
import { FUNDING_STATUS_LABELS } from "./opportunityStatus";

const eur = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const formatCents = (cents: number) => eur.format(cents / 100);

const daysLeft = (deadline: string) =>
  Math.max(0, Math.ceil((new Date(deadline).getTime() - Date.now()) / 86_400_000));

interface OpportunityCardProps {
  opportunity: Opportunity;
}

const OpportunityCard = ({opportunity} : OpportunityCardProps) => {
    const progress = opportunity.target_amount_cents > 0 
        ? Math.min(100, (opportunity.committed_cents / opportunity.target_amount_cents) * 100) : 0;
    const navigate = useNavigate();

    const opportunityType = opportunity.type;
    const opportunityPrefix = opportunityType === "real_estate" ? "real-estate" : "equity";

    const account = useAuthStore((state) => state.active_account);
    const [showLoginAlert, setShowLoginAlert] = useState(false);
    
    const handleOpportunityClick = () => {
        // El detall empresarial és públic; l'immobiliari encara demana sessió.
        if(opportunityType === "real_estate" && !account){
            setShowLoginAlert(true);
            return;
        }
        navigate(`/opportunities/${opportunityPrefix}/${opportunity.id}`);
    }
    
    return (
        <>
            <Card 
                className="cursor-pointer transition-transform duration-200 ease-out hover:scale-[1.02] motion-reduce:transition-none motion-reduce:hover:scale-100"
                onClick={handleOpportunityClick}
            >
                <Card.Header>
                    <div className="flex w-full items-start justify-between gap-3">
                        <Card.Title className="min-w-0 wrap-break-word">
                            {opportunity.title}
                        </Card.Title>
                        <SaveOpportunityButton
                            opportunityId={opportunity.id}
                            title={opportunity.title}
                            saved={opportunity.saved ?? false}
                            className="-mr-2 -mt-2"
                        />
                    </div>
                    <Card.Description className="text-sm text-muted font-semibold pb-1">
                        Oportunidad {opportunityType === "real_estate" ? "Inmobiliaria" : "Empresarial"}
                    </Card.Description>
                    <Card.Description className="flex w-full items-center gap-1">
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                            className="size-4 shrink-0"
                        >
                            <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                            <circle cx="12" cy="10" r="3" />
                        </svg>
                        <span>{opportunity.location}</span>
                    </Card.Description>
                </Card.Header>
                <Card.Content>
                    {opportunity.cover_image_url ? (
                        <img
                            src={opportunity.cover_image_url}
                            alt=""
                            loading="lazy"
                            className="h-44 w-full object-cover"
                        />
                        ) : (
                        <div className="h-44 w-full bg-muted/20" />
                    )}
                </Card.Content>
                <Card.Footer className="flex w-full items-center justify-between gap-4">
                    <div className="flex flex-1 flex-col gap-2">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted/20">
                            <div
                                className="h-full rounded-full bg-warning"
                                style={{ width: `${progress}%` }}
                            />
                        </div>
                        <div className="flex text-sm gap-1">
                            <span className="font-semibold text-foreground">
                                {formatCents(opportunity.committed_cents)}
                            </span>
                            <span className="text-muted">
                                de {formatCents(opportunity.target_amount_cents)}
                            </span>
                        </div>
                    </div>
                    {/* Una oportunitat guardada que ja no admet aportacions mostra el seu estat en lloc del
                        termini, perquè no sembli disponible per invertir (al catàleg totes ho estan). */}
                    {opportunity.funding_status && opportunity.funding_status !== "in_funding" ? (
                        <p className="shrink-0 whitespace-nowrap text-xs font-semibold text-muted">
                            {FUNDING_STATUS_LABELS[opportunity.funding_status]}
                        </p>
                    ) : (
                        <p className="shrink-0 whitespace-nowrap text-xs text-muted">
                            {daysLeft(opportunity.deadline)} días restantes
                        </p>
                    )}
                </Card.Footer>
            </Card>
            {showLoginAlert && (
                <LoginToViewDetailModal isOpen={showLoginAlert} onClose={() => setShowLoginAlert(false)} />
            )}
        </>
    );
}

export default OpportunityCard;