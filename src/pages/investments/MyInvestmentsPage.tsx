import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Alert, Button, buttonVariants, Card, Spinner } from "@heroui/react";
import { useInvestmentStore, type Investment } from "../../store/useInvestmentStore";
import CompletedInvestmentCard from "./CompletedInvestmentCard";
import DistributionNotices from "./DistributionNotices";
import InvestmentCard from "./InvestmentCard";
import InvestmentsSummary from "./InvestmentsSummary";
import RetireCommitmentModal from "./RetireCommitmentModal";

// «Mis inversiones» (US05.1): totes les inversions de l'usuari amb l'estat actual de cada
// oportunitat. Les completades van agrupades per oportunitat amb els imports rebuts dels
// repartiments (US08.3); els compromisos reservats, per separat. Des d'aquí només es pot retirar
// un compromís abans del tancament (US03.2).
export default function MyInvestmentsPage() {
  const status = useInvestmentStore((state) => state.status);
  const details = useInvestmentStore((state) => state.details);
  const data = useInvestmentStore((state) => state.investments);
  const fetchInvestments = useInvestmentStore((state) => state.fetchInvestments);

  // Aportació del diàleg de retirada obert, i l'última retirada, que s'anuncia fins a la propera.
  const [retiring, setRetiring] = useState<Investment | null>(null);
  const [retired, setRetired] = useState<Investment | null>(null);

  const openRetirement = (investment: Investment) => {
    setRetired(null);
    setRetiring(investment);
  };

  // Cada visita torna a consultar l'estat: el progrés i els terminis canvien amb el temps.
  useEffect(() => {
    void fetchInvestments();
  }, [fetchInvestments]);

  const commitments = data?.commitments ?? [];
  const completed = data?.investments ?? [];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex max-w-5xl flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Mis inversiones</h1>
          <p className="mt-2 text-muted">Consulta tus inversiones y los importes que has recibido de cada una.</p>
          <p className="mt-1 text-sm text-muted">Entorno de simulación. Estos importes no representan dinero real.</p>
        </div>

        {retired && (
          <div role="status">
            <Alert status="success">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>Compromiso retirado correctamente</Alert.Title>
              </Alert.Content>
            </Alert>
          </div>
        )}

        {(status === "idle" || status === "loading") && (
          <div role="status" className="flex items-center gap-3 py-12 text-muted">
            <Spinner size="sm" color="current" aria-hidden="true" />
            Cargando tus inversiones…
          </div>
        )}

        {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
        {status === "error" && details && (
          <div role="alert" className="flex flex-col items-start gap-3">
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{details}</Alert.Description>
              </Alert.Content>
            </Alert>
            <Button variant="secondary" onPress={() => void fetchInvestments()}>
              Reintentar
            </Button>
          </div>
        )}

        {status === "success" && data && commitments.length === 0 && completed.length === 0 && (
          <Card className="flex flex-col items-center gap-1 border border-dashed border-border p-8 text-center shadow-none">
            <h2 className="text-lg font-semibold text-foreground">Aún no has realizado ninguna inversión</h2>
            <p className="text-sm text-muted">Cuando comprometas una inversión en una oportunidad, aparecerá aquí.</p>
            <Link
              to="/opportunities"
              className={`${buttonVariants({ variant: "primary" })} mt-3 bg-warning text-warning-foreground hover:bg-warning/90`}
            >
              Explorar oportunidades
            </Link>
          </Card>
        )}

        {status === "success" && data && (commitments.length > 0 || completed.length > 0) && (
          <>
            <InvestmentsSummary summary={data.summary} />
            <section aria-labelledby="investments-list" className="flex flex-col gap-4">
              <h2 id="investments-list" className="text-xl font-semibold text-foreground">Inversiones</h2>
              {/* Primer les completades, una per oportunitat; després els compromisos reservats, cadascun
                  per separat. Totes dues llistes, en l'ordre en què les envia el backend. */}
              <ul className="flex flex-col gap-4">
                {completed.map((investment) => (
                  <li key={`completed-${investment.opportunity.id}`}>
                    <CompletedInvestmentCard investment={investment} />
                  </li>
                ))}
                {commitments.map((investment) => (
                  <li key={investment.id}>
                    <InvestmentCard investment={investment} onRetire={openRetirement} />
                  </li>
                ))}
              </ul>
            </section>
            {completed.length > 0 && <DistributionNotices />}
          </>
        )}
      </div>

      {retiring && (
        <RetireCommitmentModal
          investment={retiring}
          onClose={() => setRetiring(null)}
          onRetired={(investment) => {
            setRetiring(null);
            setRetired(investment);
          }}
        />
      )}
    </div>
  );
}
