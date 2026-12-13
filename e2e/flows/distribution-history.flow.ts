import { expect, test, type Page } from "@playwright/test";
import { loginThroughUi, logoutThroughUi } from "../support/accounts";
import { eur } from "../support/money";
import { openMySpaceSection } from "../support/my-space";
import { COMPLETED_ACQUISITIONS, PORTFOLIO, SEEDED_PROMOTER } from "../support/seed";

const card = (page: Page, title: string) => page.getByRole("article", { name: title, exact: true });
const history = (page: Page, title: string) => card(page, title).getByRole("region", { name: "Repartos", exact: true });

// US08.2. Només llegeix: els repartiments els fa el seed. El c4 (actualització després de repartir)
// és a `distribute-funds.flow.ts`, l'únic flux que pot repartir.
export const registerDistributionHistoryFlow = () => {
  test.describe("Flujo de Historial de repartos (US08.2)", () => {
    test("la entidad promotora consulta cuánto ha repartido en cada oportunidad y cuándo, sin datos de los inversores", async ({ page }) => {
      const { promoter, distributed, withoutDistributions, distributionsCents } = COMPLETED_ACQUISITIONS;
      await loginThroughUi(page, promoter);
      await openMySpaceSection(page, "Mis oportunidades");

      await test.step("US08.2 c1 · Total repartido en la oportunidad", async () => {
        const total = distributionsCents.reduce((sum, cents) => sum + cents, 0);
        await expect(history(page, distributed).getByText("Total repartido")).toContainText(eur(total));
      });

      await test.step("US08.2 c2 · Cada reparto con su fecha e importe, del más reciente al más antiguo", async () => {
        const rows = history(page, distributed).getByRole("row").filter({ has: page.getByRole("cell") });
        await expect(rows).toHaveCount(distributionsCents.length);
        for (const [index, cents] of distributionsCents.entries()) {
          await expect(rows.nth(index).getByRole("cell")).toHaveText([/^\d{1,2} \p{L}+ \d{4}, \d{2}:\d{2}$/u, eur(cents)]);
        }
      });

      await test.step("US08.2 c3 · Con la adquisición completada y sin repartos, lo indica", async () => {
        await expect(history(page, withoutDistributions)).toContainText("Aún no has hecho ningún reparto.");
        await expect(history(page, withoutDistributions).getByText("Total repartido")).toHaveCount(0);
      });

      const own = await page.request.get("/api/me/opportunities");
      expect(own.status()).toBe(200);
      const id = ((await own.json()).opportunities as { id: number; title: string }[])
        .find((item) => item.title === distributed)!.id;
      const path = `/api/me/opportunities/${id}/distributions`;

      await test.step("US08.2 c5 · Ni la pantalla ni la consulta incluyen la identidad o el importe de ningún inversor", async () => {
        await expect(history(page, distributed).getByRole("columnheader")).toHaveText(["Fecha y hora", "Importe"]);
        const response = await page.request.get(path);
        expect(response.status()).toBe(200);
        const fields = ((await response.json()) as object[]).map((item) => Object.keys(item).sort());
        expect(fields).toEqual(distributionsCents.map(() => ["amount_cents", "created_at", "id", "opportunity_id"]));
      });

      await logoutThroughUi(page);
      await loginThroughUi(page, SEEDED_PROMOTER);

      await test.step("US08.2 c5 · Otra entidad promotora no puede consultar esos repartos", async () => {
        expect((await page.request.get(path)).status()).toBe(404);
      });

      await test.step("US08.2 c3 · Sin la adquisición completada, no hay información de repartos", async () => {
        await openMySpaceSection(page, "Mis oportunidades");
        await expect(card(page, PORTFOLIO.funded)).toBeVisible();
        await expect(page.getByRole("region", { name: "Repartos", exact: true })).toHaveCount(0);
      });
    });
  });
};
