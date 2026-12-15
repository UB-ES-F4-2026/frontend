import { expect, test } from "@playwright/test";
import { catalogCard, catalogResponse } from "../support/pages";
import { PORTFOLIO } from "../support/seed";

// Només consulta oportunitats de referència: cap compte ni escriptura compartida.
// Obrir el detall des del catàleg és l'accés de US02.2.1 (apartat 1.2.1, sense
// criteri numerat a la targeta) i el criteri c1 de US02.2.2.
export const registerOpportunityScrollFlow = () => {
  test.describe("Flujo de Desplazamiento del Catálogo al Detalle (US02.2.1 y US02.2.2)", () => {
    for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 720 }]) {
      for (const [type, title, route, story, criterion] of [
        ["inmobiliaria", PORTFOLIO.realEstateInFunding, "real-estate", "US02.2.1", "US02.2.1"],
        ["empresarial", PORTFOLIO.equityInFunding, "equity", "US02.2.2", "US02.2.2 c1"],
      ] as const) {
        test(`${story} · ${type}, ${viewport.width} px: el detalle empieza arriba y «Atrás» vuelve al punto del catálogo`, async ({ page }) => {
          await page.setViewportSize(viewport);
          let catalogPosition = 0;

          await test.step(`${criterion} · Al abrir el detalle desde el catálogo desplazado, empieza arriba del todo`, async () => {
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

          await test.step(`${criterion} · «Atrás» recupera la posición del catálogo, también tras bajar por el detalle`, async () => {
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
