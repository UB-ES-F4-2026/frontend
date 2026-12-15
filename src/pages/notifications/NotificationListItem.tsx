import { Link } from "react-router";
import type { NotificationItem } from "../../store/useNotificationStore";
import Icon from "../opportunities/common/OpportunityIcon";
import { formatShortDate } from "../opportunities/common/opportunityStatus";
import ReceivedAmount from "./ReceivedAmount";

// Una fila de la llista: tota la fila obre la notificació. Les no llegides van en negreta i amb la
// icona en groc; el text «Sin leer» ho diu també als lectors de pantalla. Una novetat porta un sobre,
// i un repartiment, el moneder on s'ha abonat l'import.
export default function NotificationListItem({ notification }: { notification: NotificationItem }) {
  const unread = !notification.is_read;
  const icon = notification.type === "distribution" ? "wallet" : unread ? "mail" : "mailOpen";

  return (
    <Link
      to={`/notifications/${notification.id}`}
      className="flex gap-4 px-5 py-4 transition-colors hover:bg-surface-secondary focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus sm:px-6"
    >
      <span
        className={`grid size-10 shrink-0 place-items-center rounded-full ${
          unread ? "bg-warning text-warning-foreground" : "bg-default text-muted"
        }`}
      >
        <Icon name={icon} size={20} />
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {unread && <span className="sr-only">Sin leer.</span>}
        <span className="flex items-baseline justify-between gap-3">
          <span className={`min-w-0 text-sm text-foreground wrap-break-word ${unread ? "font-semibold" : "font-normal"}`}>
            {notification.opportunity_title}
          </span>
          <time dateTime={notification.published_at} className="shrink-0 text-sm text-muted tabular-nums">
            {formatShortDate(notification.published_at)}
          </time>
        </span>
        <span className={`text-foreground wrap-break-word ${unread ? "font-bold" : "font-normal"}`}>
          {notification.type === "distribution" ? "Reparto recibido" : notification.title}
        </span>
        <span className="text-sm text-muted wrap-break-word">
          {notification.type === "distribution" ? <ReceivedAmount cents={notification.amount_cents} /> : notification.preview}
        </span>
      </span>
    </Link>
  );
}
