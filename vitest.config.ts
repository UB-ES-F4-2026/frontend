import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    // Els formularis amb `userEvent.type` triguen diversos segons per test a jsdom; amb tots els
    // fitxers en paral·lel superen els 5 s per defecte sense que hi hagi cap error.
    testTimeout: 20_000,
    coverage: {
      // Vitest llegeix aquest fitxer i no `vite.config.ts`: els informes es declaren aquí.
      // Són els per defecte més `json-summary`, que alimenta el resum i les mètriques de la CI.
      reporter: ["text", "html", "clover", "json", "json-summary"],
    },
  },
});
