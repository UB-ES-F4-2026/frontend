import { expect, test } from "@playwright/test";
import { catalogCard, catalogResponse } from "../support/pages";
import { PORTFOLIO } from "../support/seed";

// Només consulta oportunitats de referència: cap compte ni escriptura compartida.
export const registerOpportunityScrollFlow = () => {
  test.describe("BUG08 #178 · desplaçament del catàleg i del detall", () => {
    for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 720 }]) {
      for (const [type, title, route] of [
        ["immobiliària", PORTFOLIO.realEstateInFunding, "real-estate"],
        ["empresarial", PORTFOLIO.equityInFunding, "equity"],
      ] as const) {
        test(`${type}, ${viewport.width} px: detall a dalt i Enrere al punt del catàleg`, async ({ page }) => {
          await page.setViewportSize(viewport);
          let catalogPosition = 0;

          await test.step("#178 CA1–CA3 · Obrir un detall des del catàleg realment desplaçat", async () => {
            const { items } = await catalogResponse(page, () => page.goto("/opportunities"));
            await expect(page.getByRole("heading", { level: 3 })).toHaveText(items.map((item) => item.title));
            const card = catalogCard(page, title);
            await card.evaluate((element) => element.scrollIntoView({ block: "center" }));
            await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
            catalogPosition = await page.evaluate(() => window.scrollY);
            await card.click();

            await expect(page).toHaveURL(new RegExp(`/opportunities/${route}/\\d+$`));
            await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
            await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
          });

          await test.step("#178 · Enrere recupera la posició del catàleg, també després de baixar pel detall", async () => {
            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
            await catalogResponse(page, () => page.goBack());

            await expect(page).toHaveURL(/\/opportunities$/);
            await expect(catalogCard(page, title)).toBeAttached();
            await expect.poll(async () => Math.abs(
              await page.evaluate(() => window.scrollY) - catalogPosition,
            )).toBeLessThanOrEqual(2);
          });
        });
      }
    }
  });
};
