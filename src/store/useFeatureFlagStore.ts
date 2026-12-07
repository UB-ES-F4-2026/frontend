import { create } from "zustand";
import { fintechGet } from "../service/api";
import type { RequestStatus } from "../service/api";

// Contracte de GET /api/feature-flags (backend: app/api/routes/feature_flags.py): el backend
// avalua cada flag per a la sessió actual i només envia el resultat, mai les regles.
export type FeatureFlags = Record<string, boolean>;

interface FeatureFlagState {
  status: "idle" | RequestStatus;
  flags: FeatureFlags;
  load: (signal?: AbortSignal) => Promise<void>;
}

// Només s'accepten booleans: qualsevol altra cosa compta com a flag apagat.
const onlyBooleans = (data: unknown): FeatureFlags => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
  return Object.fromEntries(
    Object.entries(data).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"),
  );
};

export const useFeatureFlagStore = create<FeatureFlagState>((set) => ({
  status: "idle",
  flags: {},

  load: async (signal) => {
    set({ status: "loading" });
    try {
      const data = await fintechGet<unknown>("/feature-flags", { signal, skipSessionRedirect: true });
      if (signal?.aborted) return;
      set({ status: "success", flags: onlyBooleans(data) });
    } catch {
      // Una petició substituïda per una altra (canvi de sessió) no ha de tocar l'estat.
      if (signal?.aborted) return;
      // Sense resposta, cap funcionalitat en proves es mostra: tots els flags apagats.
      set({ status: "error", flags: {} });
    }
  },
}));
