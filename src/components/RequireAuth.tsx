import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { Spinner } from "@heroui/react";
import { useAuthStore } from "../store/useAuthStore";
import PromoterOnlyNotice from "./PromoterOnlyNotice";
import NoPermissionNotice from "./NoPermissionNotice";

interface RequireAuthProps {
  children: ReactNode;
  // Només per a comptes amb entitat promotora: la resta veu un avís amb «Volver al inicio».
  promoter?: boolean;
  // Només per a moderadors (US07.0): la resta veu «No tienes permisos para acceder a esta sección.»
  moderator?: boolean;
  // Amb `moderator`: en lloc de l'avís, es torna a l'inici sense cap missatge (US07.2, criteri 10).
  quiet?: boolean;
}

// Rutes privades: el visitant va al login abans de demanar cap dada privada.
export default function RequireAuth({ children, promoter = false, moderator = false, quiet = false }: RequireAuthProps) {
  const account = useAuthStore((state) => state.active_account);
  const sessionChecked = useAuthStore((state) => state.sessionChecked);

  if (account) {
    if (promoter && !account.is_promoter) return <PromoterOnlyNotice />;
    // El contingut no es munta: no es demana cap dada de moderació.
    if (moderator && !account.is_moderator) return quiet ? <Navigate to="/" replace /> : <NoPermissionNotice />;
    return children;
  }
  if (sessionChecked) return <Navigate to="/login" replace />;

  // En recarregar, esperem la recuperació de la sessió en lloc d'expulsar l'usuari.
  return (
    <div className="flex flex-1 items-center justify-center py-12" role="status">
      <Spinner aria-hidden="true" />
      <span className="sr-only">Comprobando la sesión…</span>
    </div>
  );
}
