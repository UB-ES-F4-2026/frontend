import { useFeatureFlagStore } from "../store/useFeatureFlagStore";

// Un flag desconegut, encara no carregat o amb error de xarxa és un flag apagat.
export function useFeatureFlag(name: string): boolean {
  return useFeatureFlagStore((state) => state.flags[name] === true);
}
