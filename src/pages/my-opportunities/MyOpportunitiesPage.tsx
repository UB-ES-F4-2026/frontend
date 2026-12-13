import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Alert, Button, Card, Spinner } from "@heroui/react";
import PromoterOnlyNotice from "../../components/PromoterOnlyNotice";
import { formatEuroCents } from "../../service/money";
import { useAuthStore } from "../../store/useAuthStore";
import { useOpportunityEditStore } from "../../store/useOpportunityEditStore";
import { useOpportunityStore, type PromoterOpportunity } from "../../store/useOpportunityStore";
import { useWalletStore } from "../../store/useWalletStore";
import CancelOpportunityDialog from "./CancelOpportunityDialog";
import { readCreatedOpportunity, readEditedOpportunity } from "./createdOpportunity";
import DistributeFundsDialog from "./DistributeFundsDialog";
import { distributeButtonId, opportunityTitleId } from "./myOpportunitiesFormat";
import MyOpportunitiesSummary from "./MyOpportunitiesSummary";
import MyOpportunityCard from "./MyOpportunityCard";
import OpportunityTypeDialog from "./OpportunityTypeDialog";
import PublishAnnouncementDialog from "./PublishAnnouncementDialog";

const PRIMARY = "bg-warning text-warning-foreground hover:bg-warning/90";

// «Mis oportunidades» (US05.2): resum i llista de les oportunitats de l'entitat promotora, també
// les finançades, vençudes, tancades i pendents de revisió. La creació (US06.1), l'edició i la
// cancel·lació (US06.2) i el repartiment de fons (US08.1) comencen aquí.
export default function MyOpportunitiesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [notice, setNotice] = useState(() => readCreatedOpportunity(location.state));
  const [edited, setEdited] = useState(() => readEditedOpportunity(location.state));
  const [choosingType, setChoosingType] = useState(false);
  // Oportunitat del formulari «Publicar novedad» obert (US06.3) i avís en tornar-ne.
  const [publishingIn, setPublishingIn] = useState<PromoterOpportunity | null>(null);
  const [announcementPublished, setAnnouncementPublished] = useState(false);
  const announcementRef = useRef<HTMLDivElement>(null);
  // Oportunitat del diàleg «Repartir fondos» obert (US08.1).
  const [distributingIn, setDistributingIn] = useState<PromoterOpportunity | null>(null);
  // Oportunitat on ha de tornar el focus quan la llista torni a ser-hi (vegeu més avall).
  const [distributeFocus, setDistributeFocus] = useState<number | null>(null);

  // Diàleg de cancel·lació: l'oportunitat es conserva en tancar-lo, per a l'animació de sortida.
  const [toCancel, setToCancel] = useState<PromoterOpportunity | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  // Quantes cancel·lacions s'han fet a la pàgina: cadascuna torna a mostrar l'avís i hi porta el focus.
  const [cancelledCount, setCancelledCount] = useState(0);
  const cancelledNoticeRef = useRef<HTMLDivElement>(null);

  const accountId = useAuthStore((state) => state.active_account?.id);
  const status = useOpportunityStore((state) => state.myOpportunitiesStatus);
  const error = useOpportunityStore((state) => state.myOpportunitiesError);
  const data = useOpportunityStore((state) => state.myOpportunities);
  const promoterName = useOpportunityStore((state) => state.promoterName);
  const fetchMyOpportunities = useOpportunityStore((state) => state.fetchMyOpportunities);
  const resetMyOpportunities = useOpportunityStore((state) => state.resetMyOpportunities);
  const resetCancel = useOpportunityEditStore((state) => state.resetCancel);
  const fetchBalance = useWalletStore((state) => state.fetchBalance);

  // L'avís es mostra una vegada: es treu de l'historial perquè no torni en recarregar.
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  // En mòbil el botó és a la targeta, molt per sota de l'avís: en publicar, la pàgina es desplaça
  // fins a l'avís si no es veu. Amb «nearest», si ja és visible (escriptori) no es mou.
  useEffect(() => {
    if (!announcementPublished) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    announcementRef.current?.scrollIntoView?.({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
  }, [announcementPublished]);

  // Cada visita torna a consultar l'estat: els imports i els terminis canvien amb el temps. En
  // sortir o canviar de compte es descarten les dades, perquè el compte següent no les vegi.
  useEffect(() => {
    if (accountId === undefined) return;
    void fetchMyOpportunities(accountId);
    return resetMyOpportunities;
  }, [accountId, fetchMyOpportunities, resetMyOpportunities]);

  // En sortir de la pàgina, una cancel·lació que encara no ha respost ja no actualitza res.
  useEffect(() => resetCancel, [resetCancel]);

  // La targeta cancel·lada desapareix i, amb ella, el botó on el diàleg tornaria el focus. Quan el
  // diàleg acaba de tancar-se, si el focus s'ha perdut, va a l'avís: el teclat no perd el lloc.
  useEffect(() => {
    if (cancelledCount === 0) return;
    let frame = requestAnimationFrame(function moveFocus() {
      if (document.querySelector("[role='alertdialog']")) frame = requestAnimationFrame(moveFocus);
      else if (document.activeElement === document.body) cancelledNoticeRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [cancelledCount]);

  // En tancar «Repartir fondos» després d'un error, la llista es torna a llegir i, mentre es
  // carrega, desapareix el botó on el diàleg tornaria el focus. Quan torna, si el focus s'ha perdut,
  // va al botó o, si ja no es pot repartir, al títol de l'oportunitat.
  useEffect(() => {
    if (distributeFocus === null || status === "idle" || status === "loading") return;
    const frame = requestAnimationFrame(() => {
      setDistributeFocus(null);
      if (status !== "success" || document.activeElement !== document.body) return;
      const target =
        document.getElementById(distributeButtonId(distributeFocus)) ??
        document.getElementById(opportunityTitleId(distributeFocus))?.querySelector("a");
      target?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [distributeFocus, status]);

  const openCancel = (opportunity: PromoterOpportunity) => {
    resetCancel();
    setToCancel(opportunity);
    setConfirmingCancel(true);
  };

  const closeCancel = () => {
    // Si un intent ha fallat, l'oportunitat pot haver canviat (o haver-se cancel·lat sense resposta).
    const failed = useOpportunityEditStore.getState().cancelStatus === "error";
    setConfirmingCancel(false);
    resetCancel();
    if (failed && accountId !== undefined) void fetchMyOpportunities(accountId);
  };

  const onCancelled = (opportunity: PromoterOpportunity) => {
    setConfirmingCancel(false);
    resetCancel();
    // Només es veu l'avís de l'última acció.
    setNotice(null);
    setEdited(false);
    setCancelledCount((count) => count + 1);
    setAnnouncementPublished(false);
    // La cancel·lada deixa la llista i el resum canvia; si tenia imports, el saldo també.
    if (accountId !== undefined) void fetchMyOpportunities(accountId);
    if (opportunity.committed_cents > 0) void fetchBalance();
  };

  // El backend no reconeix l'entitat: el mateix avís que per als comptes sense entitat.
  if (status === "error" && error === "forbidden") return <PromoterOnlyNotice />;

  const opportunities = data?.opportunities ?? [];
  const hasPublished = (data?.summary.published_count ?? 0) > 0;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex max-w-5xl flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Mis oportunidades</h1>
            <p className="mt-2 text-muted">Consulta tus oportunidades y cómo avanza su financiación.</p>
            {promoterName && <p className="mt-1 text-sm text-muted">{promoterName}</p>}
          </div>
          <Button className={`${PRIMARY} w-full sm:w-auto`} onPress={() => setChoosingType(true)}>
            <span aria-hidden="true">+</span> Crear oportunidad
          </Button>
        </div>

        {notice && (
          <div role="status">
            <Alert status="success">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>Oportunidad enviada a revisión</Alert.Title>
                <Alert.Description>
                  «{notice.title}» se publicará cuando sea aprobada.
                  {notice.initialContributionCents !== null &&
                    ` Se han reservado ${formatEuroCents(notice.initialContributionCents)} de tu saldo como aportación inicial.`}
                </Alert.Description>
              </Alert.Content>
            </Alert>
          </div>
        )}

        {/* La regió és sempre al DOM perquè els lectors de pantalla anunciïn l'avís quan hi entra:
            una regió que apareix ja amb el text no sempre s'anuncia. Buida, el marge negatiu
            compensa el `gap` de la columna i no ocupa espai. `scroll-mt-24` el deixa sota la capçalera
            fixa quan s'hi desplaça la pàgina. */}
        <div ref={announcementRef} role="status" className="scroll-mt-24 empty:-mt-6">
          {/* Fons verd suau i text en verd fosc (tokens «soft» de HeroUI), com a la maqueta del PO. */}
          {announcementPublished && (
            <Alert status="success" className="border border-success/40 bg-success-soft">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title className="font-semibold">Novedad publicada correctamente.</Alert.Title>
              </Alert.Content>
            </Alert>
          )}
        </div>

        {edited && (
          <div role="status">
            <Alert status="success">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>Cambios guardados correctamente.</Alert.Title>
              </Alert.Content>
            </Alert>
          </div>
        )}

        {cancelledCount > 0 && (
          <div role="status" ref={cancelledNoticeRef} tabIndex={-1} className="rounded-2xl focus-visible:outline-2 focus-visible:outline-warning">
            <Alert status="success">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>Oportunidad cancelada correctamente.</Alert.Title>
              </Alert.Content>
            </Alert>
          </div>
        )}

        {(status === "idle" || status === "loading") && (
          <div role="status" className="flex items-center gap-3 py-12 text-muted">
            <Spinner size="sm" color="current" aria-hidden="true" />
            Cargando tus oportunidades…
          </div>
        )}

        {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
        {status === "error" && error && (
          <div role="alert" className="flex flex-col items-start gap-3">
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{error}</Alert.Description>
              </Alert.Content>
            </Alert>
            <Button variant="secondary" onPress={() => accountId !== undefined && void fetchMyOpportunities(accountId)}>
              Reintentar
            </Button>
          </div>
        )}

        {status === "success" && data && (
          <>
            {opportunities.length > 0 && <MyOpportunitiesSummary summary={data.summary} />}

            {!hasPublished && (
              <Card className="flex flex-col items-center gap-1 border border-dashed border-border p-8 text-center shadow-none">
                <h2 className="text-lg font-semibold text-foreground">Aún no has publicado ninguna oportunidad</h2>
                <p className="text-sm text-muted">Cuando crees una oportunidad, aparecerá aquí.</p>
              </Card>
            )}

            {opportunities.length > 0 && (
              <section aria-labelledby="my-opportunities-list" className="flex flex-col gap-4">
                <h2 id="my-opportunities-list" className="text-xl font-semibold text-foreground">Oportunidades</h2>
                {/* El backend ja les envia de la publicada més recentment a la més antiga. */}
                <ul className="flex flex-col gap-4">
                  {opportunities.map((opportunity) => (
                    <li key={opportunity.id}>
                      <MyOpportunityCard
                        opportunity={opportunity}
                        onCancel={openCancel}
                        onDistribute={setDistributingIn}
                        onPublishAnnouncement={(selected) => {
                          setAnnouncementPublished(false);
                          setPublishingIn(selected);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      <OpportunityTypeDialog isOpen={choosingType} onClose={() => setChoosingType(false)} />
      {publishingIn && (
        <PublishAnnouncementDialog
          opportunity={publishingIn}
          onClose={() => setPublishingIn(null)}
          onPublished={() => {
            setPublishingIn(null);
            setAnnouncementPublished(true);
            setNotice(null);
            setEdited(false);
            setCancelledCount(0);
          }}
        />
      )}

      {distributingIn && (
        <DistributeFundsDialog
          opportunity={distributingIn}
          onClose={() => setDistributingIn(null)}
          onRefresh={() => {
            if (accountId === undefined) return;
            setDistributeFocus(distributingIn.id);
            void fetchMyOpportunities(accountId);
          }}
        />
      )}

      <CancelOpportunityDialog
        isOpen={confirmingCancel}
        opportunity={toCancel}
        onClose={closeCancel}
        onCancelled={onCancelled}
      />
    </div>
  );
}
