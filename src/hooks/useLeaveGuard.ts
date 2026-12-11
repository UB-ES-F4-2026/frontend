import { useEffect, useEffectEvent } from "react";
import { useLocation } from "react-router";

// Mentre `active`, un clic en un enllaç intern que porta fora de la pàgina actual no navega:
// la destinació es passa a `onLeave`, perquè la pàgina demani confirmació i hi vagi si cal.
// L'app usa <BrowserRouter>, que no té `useBlocker`; per això s'escolten els clics al document,
// abans que arribin a React Router. No cobreix el botó «enrere» del navegador, recarregar la
// pàgina ni les navegacions fetes amb `navigate()` (desar, tancar la sessió, sessió caducada).
export function useLeaveGuard(active: boolean, onLeave: (to: string) => void) {
  const { pathname } = useLocation();
  const leave = useEffectEvent(onLeave);

  useEffect(() => {
    if (!active) return;
    const handleClick = (event: MouseEvent) => {
      // Obrir l'enllaç en una pestanya o finestra nova no fa sortir d'aquesta pàgina.
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href);
      if (url.origin !== window.location.origin || url.pathname === pathname) return;
      event.preventDefault();
      event.stopPropagation();
      leave(`${url.pathname}${url.search}${url.hash}`);
    };
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [active, pathname]);
}
