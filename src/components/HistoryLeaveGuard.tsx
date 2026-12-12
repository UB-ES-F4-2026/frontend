import { useContext, useEffect } from "react";
import { UNSAFE_DataRouterContext, useBlocker } from "react-router";
import DiscardDialog from "../pages/my-opportunities/create/DiscardDialog";

// El router de dades permet aturar també el botó enrere, abans de desmuntar el formulari.
function HistoryBlocker({ active }: { active: boolean }) {
  const blocker = useBlocker(({ historyAction, currentLocation, nextLocation }) =>
    active && historyAction === "POP" && currentLocation.pathname !== nextLocation.pathname);
  return <DiscardDialog isOpen={blocker.state === "blocked"}
    heading="¿Descartar los cambios?" description="Se perderán los cambios realizados."
    discardLabel="Descartar cambios"
    onKeepEditing={() => { if (blocker.state === "blocked") blocker.reset(); }}
    onDiscard={() => { if (blocker.state === "blocked") blocker.proceed(); }} />;
}

export default function HistoryLeaveGuard({ active }: { active: boolean }) {
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  useEffect(() => {
    if (!active) return;
    const preventUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventUnload);
    return () => window.removeEventListener("beforeunload", preventUnload);
  }, [active]);
  // MemoryRouter de les proves de component no gestiona historial del navegador.
  return dataRouter ? <HistoryBlocker active={active} /> : null;
}
