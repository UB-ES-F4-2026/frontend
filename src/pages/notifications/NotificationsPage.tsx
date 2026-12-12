import { useEffect } from "react";
import { Outlet } from "react-router";
import { useAuthStore } from "../../store/useAuthStore";
import { useNotificationStore } from "../../store/useNotificationStore";

// «Notificaciones» (US05.3): les novetats de les oportunitats on l'usuari ha invertit. Títol i
// subtítol comuns a la llista i al detall, que es pinten a sota.
export default function NotificationsPage() {
  const accountId = useAuthStore((state) => state.active_account?.id);
  const reset = useNotificationStore((state) => state.reset);

  // La llista es conserva entre la llista i el detall; en sortir de la secció o canviar de compte
  // es descarta, perquè mai es vegin les notificacions d'un altre compte.
  useEffect(() => reset, [accountId, reset]);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex max-w-3xl flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Notificaciones</h1>
          <p className="mt-2 text-muted">Consulta las novedades de las oportunidades en las que has invertido.</p>
        </div>

        <Outlet />
      </div>
    </div>
  );
}
