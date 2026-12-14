import { Link, NavLink, useLocation, useNavigate } from "react-router";
import { Button, buttonVariants } from "@heroui/react";

import { isMySpacePath, MY_SPACE_HOME } from "../pages/my-space/mySpaceSections";
import { useAuthStore } from "../store/useAuthStore";

const Header = () => {
  const account = useAuthStore((state) => state.active_account);
  const status = useAuthStore((state) => state.status);
  const details = useAuthStore((state) => state.details);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const inMySpace = isMySpacePath(useLocation().pathname);
  const handleLogout = async () => {
    if (await logout()) navigate("/login", { replace: true });
  };
  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    isActive
        ? "font-semibold text-warning"
        : "font-medium text-muted transition-colors hover:text-foreground";

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/70 backdrop-blur-md">
      <nav
        aria-label="Navegación principal"
        className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6"
      >

        <Link to="/" className="flex items-center gap-2">
          {/* El cercle repeteix el nom: s'amaga a les tecnologies d'assistència. */}
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-xs font-extrabold text-brand-foreground">
            F4
          </span>
          {/* Amb sessió, en mòbil cedim l'espai a «Mi espacio»; el nom continua al nom accessible. */}
          <p className={`whitespace-nowrap text-xl font-extrabold tracking-tight text-brand ${account ? "sr-only sm:not-sr-only" : ""}`}>
            Grupo F4
          </p>
        </Link>

        <div className="hidden items-center gap-8 sm:flex">
          <NavLink to="/" end className={navLinkClass}>Inicio</NavLink>
          <NavLink to="/opportunities" className={navLinkClass}>Oportunidades</NavLink>
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          {account ? (
            <>
              {/* Fora del bloc ocult en mòbil: «Mi espacio» ha de ser accessible a qualsevol amplada.
                  Queda actiu a totes les seves seccions i als fluxos que en pengen (US01.10). */}
              <Link
                to={MY_SPACE_HOME}
                aria-current={inMySpace ? "page" : undefined}
                className={`${navLinkClass({ isActive: inMySpace })} whitespace-nowrap`}
              >
                Mi espacio
              </Link>
              <Button variant="danger" size="lg" onPress={handleLogout} isDisabled={status === "loading"}>
                Cerrar sesión
              </Button>
              {status === "error" && <span role="alert">{details}</span>}
            </>
          ) : (
            <>
              <NavLink
                to="/login"
                className={(s) => `${navLinkClass(s)} hidden lg:block`}
              >
                Iniciar sesión
              </NavLink>

              <NavLink
                to="/register"
                className={`${buttonVariants({ variant: "primary", size: "lg" })} bg-warning text-warning-foreground hover:bg-warning/90`}
              >
                Registrarse
              </NavLink>
            </>
          )}
        </div>

      </nav>
    </header>
  );
};

export default Header;
