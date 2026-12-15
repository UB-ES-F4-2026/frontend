import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { Alert, Button, buttonVariants, Spinner } from "@heroui/react";
import { formatEuroCents } from "../../service/money";
import { MODERATION_FORBIDDEN, useModerationStore, type PendingAcquisition } from "../../store/useModerationStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { TYPE_LABELS } from "../opportunities/common/opportunityStatus";
import { MODERATION_HOME } from "./moderationSections";
import OpportunityDetailModal from "./OpportunityDetailModal";
import CompleteAcquisitionDialog from "./CompleteAcquisitionDialog";

const PRIMARY = "bg-warning text-warning-foreground hover:bg-warning/90";

// Imports de la llista com al mockup («300.000 €»): els cèntims només es mostren si n'hi ha.
const wholeEuros = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
  useGrouping: "always",
});
const formatAmount = (cents: number) => (cents % 100 === 0 ? wholeEuros.format(cents / 100) : formatEuroCents(cents));

const CELL = "px-4 py-4 align-middle";

// «Adquisiciones pendientes» (US07.2): oportunitats finançades pendents de completar, des del panell
// de moderació. El nom obre el detall de l'oportunitat en una finestra només de consulta.
export default function PendingAcquisitionsPage() {
  const status = useModerationStore((state) => state.acquisitionsStatus);
  const error = useModerationStore((state) => state.acquisitionsError);
  const acquisitions = useModerationStore((state) => state.acquisitions);
  const fetchAcquisitions = useModerationStore((state) => state.fetchAcquisitions);
  const completingId = useModerationStore((state) => state.completingId);
  const completion = useModerationStore((state) => state.completion);
  const resetCompletion = useModerationStore((state) => state.resetCompletion);
  const [openId, setOpenId] = useState<number | null>(null);
  const [completing, setCompleting] = useState<PendingAcquisition | null>(null);

  // Cada visita torna a consultar el backend i comença sense el resultat d'una compleció anterior.
  useEffect(() => {
    resetCompletion();
    void fetchAcquisitions();
    return resetCompletion;
  }, [fetchAcquisitions, resetCompletion]);

  // El backend no reconeix el compte com a moderador: es denega sense cap missatge.
  if (status === "error" && error === MODERATION_FORBIDDEN) return <Navigate to="/" replace />;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Adquisiciones pendientes</h1>
          <p className="mt-2 text-muted">Consulta y gestiona las oportunidades financiadas pendientes de completar.</p>
        </div>
        <Link to={MODERATION_HOME} className={`${buttonVariants({ variant: "outline" })} w-fit shrink-0`}>
          <Icon name="back" size={18} />
          Volver al panel
        </Link>
      </div>

      {/* Resultat de l'última compleció; la llista continua disponible a sota. */}
      {completion && (
        <div role={completion.kind === "success" ? "status" : "alert"} className="mt-8">
          <Alert status={completion.kind === "success" ? "success" : "danger"}>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{completion.message}</Alert.Description>
            </Alert.Content>
          </Alert>
        </div>
      )}

      <div className="mt-8">
        {(status === "idle" || status === "loading") && (
          <p role="status" className="flex items-center gap-3 py-12 text-muted">
            <Spinner size="sm" color="current" aria-hidden="true" />
            Cargando las adquisiciones pendientes…
          </p>
        )}

        {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
        {status === "error" && error && (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-background p-6">
            <p className="text-sm text-danger">{error}</p>
            <Button variant="secondary" onPress={() => void fetchAcquisitions()}>
              Reintentar
            </Button>
          </div>
        )}

        {status === "success" && acquisitions.length === 0 && (
          // Sobre el fons de la pàgina, com al mockup.
          <p className="py-24 text-center text-2xl font-semibold text-foreground">
            No hay adquisiciones pendientes de completar.
          </p>
        )}

        {status === "success" && acquisitions.length > 0 && (
          // En pantalles estretes la taula es desplaça dins de la seva targeta, no la pàgina.
          <div className="overflow-x-auto rounded-2xl border border-border bg-background p-3">
            <table className="w-full min-w-[44rem] border-separate border-spacing-0 text-left">
              <caption className="sr-only">Adquisiciones pendientes</caption>
              <thead>
                <tr className="bg-warning/25 text-foreground">
                  <th scope="col" className={`${CELL} rounded-l-xl font-semibold`}>Oportunidad</th>
                  <th scope="col" className={`${CELL} font-semibold`}>Tipo</th>
                  <th scope="col" className={`${CELL} font-semibold`}>Objetivo</th>
                  <th scope="col" className={`${CELL} font-semibold`}>Financiado</th>
                  <th scope="col" className={`${CELL} rounded-r-xl font-semibold`}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {acquisitions.map((acquisition) => (
                  <tr key={acquisition.id} className="[&:not(:last-child)>td]:border-b [&:not(:last-child)>td]:border-border">
                    <td className={CELL}>
                      {/* Obre una finestra, no navega: és un botó amb aspecte d'enllaç. */}
                      <button
                        type="button"
                        onClick={() => setOpenId(acquisition.id)}
                        className="text-left font-semibold text-foreground underline underline-offset-4 wrap-break-word hover:text-warning focus-visible:outline-2 focus-visible:outline-warning"
                      >
                        {acquisition.title}
                      </button>
                    </td>
                    <td className={`${CELL} text-foreground`}>{TYPE_LABELS[acquisition.type]}</td>
                    <td className={`${CELL} tabular-nums text-foreground`}>{formatAmount(acquisition.target_amount_cents)}</td>
                    <td className={`${CELL} tabular-nums text-foreground`}>{formatAmount(acquisition.committed_cents)}</td>
                    <td className={CELL}>
                      {/* Mentre se'n completa una, no se'n pot iniciar cap altra (sense dobles enviaments). */}
                      <Button
                        className={`${PRIMARY} whitespace-nowrap`}
                        isDisabled={completingId !== null}
                        onPress={() => setCompleting(acquisition)}
                      >
                        Completar adquisición
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openId !== null && <OpportunityDetailModal opportunityId={openId} onClose={() => setOpenId(null)} />}
      {completing && <CompleteAcquisitionDialog acquisition={completing} onClose={() => setCompleting(null)} />}
    </div>
  );
}
