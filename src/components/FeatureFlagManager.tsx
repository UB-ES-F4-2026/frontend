import { useEffect } from "react";
import { useAuthStore } from "../store/useAuthStore";
import { useFeatureFlagStore } from "../store/useFeatureFlagStore";

// Els flags depenen de qui és l'usuari: es demanen un cop resolta la sessió i a cada inici o
// tancament de sessió. La petició anterior s'avorta perquè una resposta tardana no la trepitgi.
export default function FeatureFlagManager() {
  const sessionChecked = useAuthStore((state) => state.sessionChecked);
  const accountId = useAuthStore((state) => state.active_account?.id ?? null);
  useEffect(() => {
    if (!sessionChecked) return;
    const controller = new AbortController();
    void useFeatureFlagStore.getState().load(controller.signal);
    return () => controller.abort();
  }, [sessionChecked, accountId]);
  return null;
}
