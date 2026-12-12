import { test, expect } from "@playwright/test";
import { createAccount, loginThroughUi, uniqueSuffix } from "../support/accounts";
import { PNG_1X1, openMyOpportunities, continueStep } from "../support/wizard";

export const registerEditOpportunityFlow = () => {
  for (const type of ["real_estate", "equity"] as const) {
    test("US06.2 · editar i descartar una oportunitat " + type, async ({ page }) => {
      test.setTimeout(90000);
      const title = "Edicio E2E " + uniqueSuffix();
      await loginThroughUi(page, await createAccount(page, "edit", { promotingEntity: {
        legal_name: "Promotora " + uniqueSuffix(), founding_year: 2015, location: "Girona",
      } }));
      const metadata = {
        type, title, description: "Descripció de la inversió de prova amb dades pròpies.",
        location: { municipality: "Girona", province: "Girona", country: "España" },
        target_amount_cents: 10000000, minimum_contribution_cents: 10000,
        deadline: new Date(Date.UTC(new Date().getFullYear() + 1, 5, 30, 10)).toISOString(),
        initial_contribution_cents: null,
        ...(type === "equity" ? { business: { sector: "technology", phase: "growth", pre_investment_valuation_cents: 100000000 } }
          : { real_estate: { purpose: "acquisition", intended_use: "sale", asset_type: "land", surface_m2: 150,
            planned_housing_units: null, estimated_works_end: null, estimated_rental_start: null,
            public_latitude: null, public_longitude: null } }),
      };
      const created = await page.request.post("/api/opportunities", { multipart: {
        metadata: JSON.stringify(metadata), images: { name: "portada.png", mimeType: "image/png", buffer: PNG_1X1 },
      } });
      expect(created.status()).toBe(201);
      const opportunity = await created.json();
      const discard = () => page.getByRole("alertdialog");
      const edit = async () => {
        await openMyOpportunities(page);
        await page.getByRole("article", { name: title }).getByRole("link", { name: "Editar", exact: true }).click();
        await expect(page.getByLabel("Título", { exact: true })).toHaveValue(title);
      };
      await test.step("US06.2 c1–c2 · Accions només gestionables i formulari amb dades actuals", edit);
      await test.step("US06.2 c4 · Cancel·lar conserva o descarta segons la confirmació", async () => {
        await page.getByLabel("Título", { exact: true }).fill(title + " descartat");
        await page.getByRole("button", { name: "Cancelar", exact: true }).click();
        await discard().getByRole("button", { name: "Seguir editando" }).click();
        await expect(page.getByLabel("Título", { exact: true })).toHaveValue(title + " descartat");
        await page.getByRole("button", { name: "Cancelar", exact: true }).click();
        await discard().getByRole("button", { name: "Descartar cambios" }).click();
        await expect(page).toHaveURL(/\/my-opportunities$/);
      });
      await edit();
      await test.step("US06.2 c4 · Atrás i recarregar protegeixen els canvis", async () => {
        await page.getByLabel("Título", { exact: true }).fill(title + " revisat");
        await page.evaluate(() => window.history.back());
        await expect(discard()).toBeVisible();
        await discard().getByRole("button", { name: "Seguir editando" }).click();
        const native = page.waitForEvent("dialog");
        void page.reload().catch(() => null);
        const prompt = await native; expect(prompt.type()).toBe("beforeunload"); await prompt.dismiss();
        await expect(page.getByLabel("Título", { exact: true })).toHaveValue(title + " revisat");
      });
      await test.step("US06.2 c3 · Desar persisteix el canvi i anuncia el resultat", async () => {
        await continueStep(page); await continueStep(page); await continueStep(page);
        await page.getByRole("button", { name: "Guardar cambios", exact: true }).click();
        await expect(page).toHaveURL(/\/my-opportunities$/);
        await expect(page.getByText("Cambios guardados correctamente.")).toBeVisible();
        const saved = await page.request.get("/api/me/opportunities/" + opportunity.id);
        expect(saved.ok()).toBeTruthy(); expect((await saved.json()).title).toBe(title + " revisat");
      });
    });
  }
};
