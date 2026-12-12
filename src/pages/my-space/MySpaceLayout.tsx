import { useEffect, useRef } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useAuthStore } from "../../store/useAuthStore";
import { mySpaceSectionsFor } from "./mySpaceSections";

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `block whitespace-nowrap border-b-4 px-1 pb-3 transition-colors ${
    isActive
      ? "border-warning font-semibold text-foreground"
      : "border-transparent font-medium text-muted hover:text-foreground"
  }`;

// «Mi espacio» (US01.10): títol i barra de pestanyes comuns a totes les seccions personals.
// Cada secció es pinta a sota amb el seu contingut i els seus permisos de sempre.
export default function MySpaceLayout() {
  const isPromoter = useAuthStore((state) => state.active_account?.is_promoter === true);
  const { pathname } = useLocation();
  const tabsRef = useRef<HTMLUListElement>(null);

  // En mòbil la barra es desplaça en horitzontal: la pestanya activa queda centrada i a la vista.
  // Només es mou la barra, mai la pàgina (scrollIntoView també desplaçaria la finestra).
  useEffect(() => {
    const list = tabsRef.current;
    const active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (list && active) list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
  }, [pathname]);

  return (
    <>
      <div className="mx-auto w-full max-w-7xl px-4 pt-8 sm:px-6 sm:pt-12">
        <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Mi espacio</h1>
        <p className="mt-2 text-muted">Consulta y gestiona tu información y actividad en la plataforma.</p>

        {/* En mòbil la barra arriba a la vora de la pantalla: la pestanya tallada indica que n'hi ha més. */}
        <nav aria-label="Secciones de Mi espacio" className="-mx-4 mt-6 border-b border-border sm:mx-0 sm:mt-8">
          {/* relative: el desplaçament de cada pestanya es mesura des de la llista. */}
          <ul ref={tabsRef} className="relative flex gap-6 overflow-x-auto px-4 sm:gap-10 sm:px-0">
            {mySpaceSectionsFor(isPromoter).map(({ label, to }) => (
              <li key={to} className="shrink-0">
                {/* Sense `end`: el detall d'una notificació manté activa «Notificaciones». */}
                <NavLink to={to} className={tabClass}>
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <Outlet />
    </>
  );
}
