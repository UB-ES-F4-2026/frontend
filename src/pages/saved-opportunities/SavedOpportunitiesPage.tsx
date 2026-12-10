import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button, buttonVariants, Label } from "@heroui/react";
import { useOpportunityStore, type OpportunityType } from "../../store/useOpportunityStore";
import OpportunityCard from "../opportunities/common/OpportunityCard";
import OpportunitiesSkeleton from "../opportunities/OpportunitiesSkeleton";
import OpportunityTypeFilter from "../opportunities/OpportunityTypeFilter";
import SearchOpportunities from "../opportunities/SearchOpportunities";

// «Oportunidades guardadas» (US02.4), dins de «Mi espacio»: les oportunitats que l'usuari ha guardat,
// amb les mateixes targetes, cerca i filtre que el catàleg. Les que ja no admeten aportacions hi
// continuen amb el seu estat; prémer el marcador ple les treu de la llista.
export default function SavedOpportunitiesPage() {
  const status = useOpportunityStore((state) => state.savedStatus);
  const details = useOpportunityStore((state) => state.savedDetails);
  const opportunities = useOpportunityStore((state) => state.savedOpportunities);
  const fetchSavedOpportunities = useOpportunityStore((state) => state.fetchSavedOpportunities);

  // Com al catàleg: la cerca aplicada és l'última que s'ha llançat; null és «Todos».
  const [appliedTerm, setAppliedTerm] = useState("");
  const [type, setType] = useState<OpportunityType | null>(null);
  const isFiltered = appliedTerm.length > 0 || type !== null;

  // Cada visita torna a consultar el backend: és qui sap què hi ha guardat i amb quin estat.
  useEffect(() => {
    void fetchSavedOpportunities();
  }, [fetchSavedOpportunities]);

  // Cercar conserva el tipus seleccionat.
  const onSearchHandler = (term: string) => {
    setAppliedTerm(term);
    void fetchSavedOpportunities(term, type);
  };

  // Canviar el tipus aplica el filtre de seguida i conserva la cerca aplicada.
  const onTypeChange = (nextType: OpportunityType | null) => {
    setType(nextType);
    void fetchSavedOpportunities(appliedTerm, nextType);
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Oportunidades guardadas</h1>
          <p className="mt-2 text-muted">Consulta las oportunidades que has guardado para revisarlas más adelante.</p>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <SearchOpportunities onSearchHandler={onSearchHandler} />
          <OpportunityTypeFilter value={type} onChange={onTypeChange} />
        </div>

        {status === "loading" && <OpportunitiesSkeleton />}

        {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
        {status === "error" && details && (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-[12px] border border-line bg-white p-6">
            <p className="text-sm text-danger">{details}</p>
            <Button variant="secondary" onPress={() => void fetchSavedOpportunities(appliedTerm, type)}>
              Reintentar
            </Button>
          </div>
        )}

        {status === "success" && opportunities.length === 0 && !isFiltered && (
          // Estat buit sobre el fons de la pàgina, sense cap caixa al voltant (US02.4, criteri 10).
          <div className="flex flex-col items-center gap-6 py-16 text-center">
            <h2 className="text-2xl font-bold text-foreground sm:text-3xl">Todavía no has guardado ninguna oportunidad</h2>
            <Link
              to="/opportunities"
              className={`${buttonVariants({ variant: "primary", size: "lg" })} bg-warning text-warning-foreground hover:bg-warning/90`}
            >
              Explorar oportunidades
            </Link>
          </div>
        )}

        {status === "success" && opportunities.length === 0 && isFiltered && (
          <div className="rounded-[12px] border border-line bg-white p-8 text-center">
            <p className="text-sm text-muted">No se encontraron oportunidades que coincidan con los criterios de búsqueda.</p>
          </div>
        )}

        {status === "success" && opportunities.length > 0 && (
          <div className="flex flex-col gap-3">
            <Label>{opportunities.length} oportunidades guardadas</Label>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {opportunities.map((item) => (
                <OpportunityCard key={item.id} opportunity={item} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
