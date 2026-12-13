import { expect, test } from "@playwright/test";
import { loginThroughUi } from "../support/accounts";
import { PORTFOLIO, SEEDED_INVESTOR, SEEDED_MODERATOR } from "../support/seed";

export function registerPendingAcquisitionsFlow() {
  test.describe("US07.2 · Adquisiciones pendientes", () => {
    test("la moderadora consulta les adquisicions i el detall superposat només de lectura", { tag: "@smoke" }, async ({ page }) => {
      // Només lectura: no es completen adquisicions ni es modifiquen les dades del seed.
      await loginThroughUi(page, SEEDED_MODERATOR);
      await page.goto("/moderation");
      await page.getByRole("link", { name: /Adquisiciones pendientes/ }).first().click();
      await test.step("US07.2 tasca #127 CA1 · Títol, subtítol, tipus i imports de la llista", async () => {
        await expect(page.getByRole("heading", { level: 1, name: "Adquisiciones pendientes" })).toBeVisible();
        await expect(page.getByText("Consulta y gestiona las oportunidades financiadas pendientes de completar.")).toBeVisible();
        const table = page.getByRole("table", { name: "Adquisiciones pendientes" });
        await expect(table.getByRole("columnheader")).toHaveText(["Oportunidad", "Tipo", "Objetivo", "Financiado", "Acción"]);
        const row = table.getByRole("row").filter({ has: page.getByRole("button", { name: PORTFOLIO.funded, exact: true }) });
        await expect(row.getByRole("cell").nth(1)).toHaveText("Inmobiliaria");
        await expect(row.getByRole("cell").nth(2)).toHaveText(/€/);
        await expect(row.getByRole("cell").nth(3)).toHaveText(await row.getByRole("cell").nth(2).innerText());
      });
      await test.step("US07.2 tasca #127 CA2 · Detall existent només de consulta, desplaçament i creu", async () => {
        // També es comprova el layout real en mòbil, sense desbordament de la pàgina.
        for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
          await page.setViewportSize(viewport);
          await page.getByRole("button", { name: PORTFOLIO.funded, exact: true }).click();
          const modal = page.getByRole("dialog", { name: "Detalle de la oportunidad" });
          await expect(modal.getByRole("heading", { level: 1, name: PORTFOLIO.funded })).toBeVisible();
          await expect(modal.getByRole("button", { name: /Quiero invertir|Guardar/ })).toHaveCount(0);
          await expect(modal.getByRole("link", { name: /Volver a oportunidades/ })).toHaveCount(0);
          await expect(page).toHaveURL(/\/moderation\/acquisitions$/);
          await modal.getByRole("button", { name: "Cerrar detalle" }).click();
          await expect(modal).toBeHidden();
          await expect(page.getByRole("table", { name: "Adquisiciones pendientes" })).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        }
      });
      await test.step("US07.2 tasca #127 CA5 · Tornada al panell", async () => {
        await page.getByRole("link", { name: "Volver al panel" }).click();
        await expect(page.getByRole("heading", { level: 1, name: "Panel de moderación" })).toBeVisible();
      });
    });

    test("US07.2 tasca #127 CA6 · Accés directe sense sessió o sense permisos", async ({ page }) => {
      await page.goto("/moderation/acquisitions");
      await expect(page).toHaveURL(/\/login$/);
      await loginThroughUi(page, SEEDED_INVESTOR);
      await page.goto("/moderation/acquisitions");
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { name: /Encuentra tu próxima/ })).toBeVisible();
      await expect(page.getByText("No tienes permisos para acceder a esta sección.")).toHaveCount(0);
      expect((await page.request.get("/api/moderation/acquisitions")).status()).toBe(403);
    });
  });
}
