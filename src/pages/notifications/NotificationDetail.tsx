import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { Alert, Button, Card, Spinner } from "@heroui/react";
import { useAuthStore } from "../../store/useAuthStore";
import { NOTIFICATION_NOT_FOUND, useNotificationStore } from "../../store/useNotificationStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { formatShortDate } from "../opportunities/common/opportunityStatus";
import ReceivedAmount from "./ReceivedAmount";

// Un identificador que no és un enter positiu no pot existir: no cal preguntar-ho al backend.
const parseId = (value: string | undefined) => (value && /^[1-9]\d{0,15}$/.test(value) ? Number(value) : null);

// La novetat completa o l'import rebut d'un repartiment, amb l'oportunitat. Obrir-la la deixa
// llegida; es pot tornar a obrir tantes vegades com calgui.
export default function NotificationDetail() {
  const id = parseId(useParams().id);
  const accountId = useAuthStore((state) => state.active_account?.id);
  const status = useNotificationStore((state) => state.detailStatus);
  const details = useNotificationStore((state) => state.detailDetails);
  const notification = useNotificationStore((state) => state.notification);
  const fetchNotification = useNotificationStore((state) => state.fetchNotification);
  const resetDetail = useNotificationStore((state) => state.resetDetail);

  // Es demana només en obrir-la, mai abans: la consulta la marca com a llegida.
  useEffect(() => {
    if (accountId === undefined || id === null) return;
    void fetchNotification(id);
    return resetDetail;
  }, [accountId, id, fetchNotification, resetDetail]);

  return (
    <>
      <Link
        to="/notifications"
        className="inline-flex min-h-12 w-fit items-center gap-3 text-sm font-semibold text-foreground underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <span aria-hidden="true">←</span> Volver a notificaciones
      </Link>

      {(id === null || status === "not_found") && (
        <div role="alert">
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{NOTIFICATION_NOT_FOUND}</Alert.Description>
            </Alert.Content>
          </Alert>
        </div>
      )}

      {id !== null && (status === "idle" || status === "loading") && (
        <div role="status" className="flex items-center gap-3 py-12 text-muted">
          <Spinner size="sm" color="current" aria-hidden="true" />
          Cargando la notificación…
        </div>
      )}

      {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
      {id !== null && status === "error" && details && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{details}</Alert.Description>
            </Alert.Content>
          </Alert>
          <Button variant="secondary" onPress={() => void fetchNotification(id)}>
            Reintentar
          </Button>
        </div>
      )}

      {/* L'id evita mostrar un instant la novetat anterior en canviar d'adreça. */}
      {status === "success" && notification?.id === id && (
        <article aria-labelledby="notification-title">
          <Card className="gap-0 overflow-hidden border border-border p-0 shadow-none">
            <header className="flex gap-4 border-b border-border px-5 py-5 sm:px-6">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/10 text-brand">
                <Icon name={notification.type === "distribution" ? "wallet" : "mailOpen"} size={20} />
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <h2 id="notification-title" className="text-xl font-semibold text-foreground wrap-break-word sm:text-2xl">
                  {notification.type === "distribution" ? "Reparto recibido" : notification.title}
                </h2>
                <p className="font-medium text-foreground wrap-break-word">{notification.opportunity_title}</p>
                <p className="text-sm text-muted">
                  <time dateTime={notification.published_at}>{formatShortDate(notification.published_at)}</time>
                </p>
              </div>
            </header>
            {notification.type === "distribution" ? (
              <p className="px-5 py-5 leading-relaxed text-foreground sm:px-6">
                <ReceivedAmount cents={notification.amount_cents} />
              </p>
            ) : (
              // El missatge pot tenir salts de línia: es conserven.
              <p className="px-5 py-5 leading-relaxed whitespace-pre-line text-foreground wrap-break-word sm:px-6">
                {notification.message}
              </p>
            )}
          </Card>
        </article>
      )}
    </>
  );
}
