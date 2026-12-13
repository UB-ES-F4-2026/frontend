import { useEffect } from "react";
import { Alert, Button, Card, Spinner } from "@heroui/react";
import { useAuthStore } from "../../store/useAuthStore";
import { useNotificationStore } from "../../store/useNotificationStore";
import Icon from "../opportunities/common/OpportunityIcon";
import NotificationListItem from "./NotificationListItem";

// Llista de «Notificaciones»: les novetats i els repartiments rebuts en una sola llista, de la més
// recent a la més antiga. Les llegides s'hi queden, al lloc que els toca per data.
export default function NotificationList() {
  const accountId = useAuthStore((state) => state.active_account?.id);
  const status = useNotificationStore((state) => state.status);
  const details = useNotificationStore((state) => state.details);
  const notifications = useNotificationStore((state) => state.notifications);
  const fetchNotifications = useNotificationStore((state) => state.fetchNotifications);

  // Cada visita torna a demanar la llista: hi poden haver arribat novetats o lectures noves.
  useEffect(() => {
    if (accountId === undefined) return;
    void fetchNotifications();
  }, [accountId, fetchNotifications]);

  if (status === "error") {
    // Sense missatge (sessió caducada), SessionManager ja porta al login.
    if (!details) return null;
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{details}</Alert.Description>
          </Alert.Content>
        </Alert>
        <Button variant="secondary" onPress={() => void fetchNotifications()}>
          Reintentar
        </Button>
      </div>
    );
  }

  if (notifications === null) {
    return (
      <div role="status" className="flex items-center gap-3 py-12 text-muted">
        <Spinner size="sm" color="current" aria-hidden="true" />
        Cargando tus notificaciones…
      </div>
    );
  }

  if (notifications.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-1 border border-dashed border-border p-8 text-center shadow-none">
        <span className="mb-2 grid size-12 place-items-center rounded-full bg-brand/10 text-brand">
          <Icon name="bell" size={22} />
        </span>
        <h2 className="text-lg font-semibold text-foreground">Todavía no tienes notificaciones.</h2>
        <p className="text-sm text-muted">Aquí aparecerán las novedades de las oportunidades en las que has invertido.</p>
      </Card>
    );
  }

  return (
    <Card className="gap-0 overflow-hidden border border-border p-0 shadow-none">
      {/* En tornar del detall es veu la llista anterior mentre s'actualitza. */}
      <ul aria-label="Notificaciones" aria-busy={status === "loading"} className="divide-y divide-border">
        {notifications.map((notification) => (
          <li key={notification.id}>
            <NotificationListItem notification={notification} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
