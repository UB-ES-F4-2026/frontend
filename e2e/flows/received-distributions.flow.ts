import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Investments } from "../../src/store/useInvestmentStore";
import { loginThroughUi, logoutThroughUi } from "../support/accounts";
import { eur } from "../support/money";
import { openMySpaceSection } from "../support/my-space";
import { expectWalletBalance, openMyBalance } from "../support/pages";
import { factValue, summary } from "../support/portfolio";
import { COMPLETED_ACQUISITIONS, RECEIVED_DISTRIBUTIONS, SEEDED_PROMOTER } from "../support/seed";

const NOTICE = "Los repartos dependen del resultado de cada inversión y pueden ser inferiores o superiores al capital invertido. La plataforma no garantiza ninguna rentabilidad.";
const dateTime = new Intl.DateTimeFormat("es-ES", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid",
});
const card = (page: Page, title: string) => page.getByRole("article", { name: title, exact: true });
const sum = (amounts: readonly number[]) => amounts.reduce((total, amount) => total + amount, 0);

async function checkEntries(scope: Locator, title: string, entries: { amount_cents: number; created_at: string }[]) {
  const rows = scope.getByRole("region", { name: title, exact: true }).getByRole("row");
  await expect(rows).toHaveCount(entries.length + 1);
  for (const [index, entry] of entries.entries()) {
    await expect(rows.nth(index + 1).getByRole("cell")).toHaveText([
      dateTime.format(new Date(entry.created_at)), eur(entry.amount_cents),
    ]);
  }
}

// Només consulta comptes reservats al seed: es pot repetir sense consumir saldos ni repartiments.
// CA1–CA7 segueixen l'ordre dels criteris de la issue frontend #166.
export const registerReceivedDistributionsFlow = () => {
  test.describe("Flujo de Importes recibidos (US08.3)", () => {
    test("la inversora consulta aportaciones agrupadas y sus repartos, y cada cuenta ve solo su parte @smoke", async ({ page }) => {
      test.setTimeout(60_000);
      const { distributed, withoutDistributions, promoter } = COMPLETED_ACQUISITIONS;
      const fixture = RECEIVED_DISTRIBUTIONS;
      await loginThroughUi(page, fixture.investor);
      await openMySpaceSection(page, "Mis inversiones");
      const response = await page.request.get("/api/me/commitments");
      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toBe("no-store");
      const data = await response.json() as Investments;
      const realEstate = data.investments.find((item) => item.opportunity.title === distributed)!;
      const equity = data.investments.find((item) => item.opportunity.title === withoutDistributions)!;

      await test.step("US08.3 CA7 · Dos aportaciones forman una sola tarjeta; ambos tipos muestran su capital invertido", async () => {
        await expect(page.getByRole("article")).toHaveCount(2);
        await expect(card(page, distributed)).toHaveCount(1);
        expect(data.commitments).toEqual([]);
        expect(realEstate.contributions.map((item) => item.amount_cents)).toEqual(fixture.realEstateContributions);
        expect(equity.contributions.map((item) => item.amount_cents)).toEqual(fixture.equityContributions);
        await checkEntries(card(page, distributed), "Tus aportaciones", realEstate.contributions);
        await checkEntries(card(page, withoutDistributions), "Tus aportaciones", equity.contributions);
        for (const title of [distributed, withoutDistributions]) {
          await expect(factValue(card(page, title), "Invertido")).toHaveText(eur(fixture.investedPerOpportunity));
          await expect(card(page, title).getByRole("button", { name: "Retirar compromiso" })).toHaveCount(0);
          await expect(card(page, title).getByRole("progressbar")).toHaveCount(0);
        }
        await expect(card(page, withoutDistributions).getByText("Participación estimada", { exact: true })).toBeVisible();
      });

      await test.step("US08.3 CA1 · Solo los importes recibidos, con fecha y hora y del más reciente al más antiguo", async () => {
        expect(realEstate.distributions.map((item) => item.amount_cents)).toEqual(fixture.investorShares);
        const dates = realEstate.distributions.map((item) => Date.parse(item.created_at));
        expect(dates).toEqual([...dates].sort((a, b) => b - a));
        await expect(factValue(card(page, distributed), "Total recibido")).toHaveText(eur(sum(fixture.investorShares)));
        await checkEntries(card(page, distributed), "Repartos recibidos", realEstate.distributions);
      });

      await test.step("US08.3 CA2 · El resumen suma todas las inversiones y los repartos, sin reservas", async () => {
        await expect(summary(page).getByRole("term")).toHaveText(["Capital invertido", "Total recibido", "Compromisos reservados"]);
        await expect(summary(page).getByRole("definition")).toHaveText([
          eur(2 * fixture.investedPerOpportunity), eur(sum(fixture.investorShares)), eur(0),
        ]);
      });

      await test.step("US08.3 CA3–CA4 · Inversión sin repartos, aviso de rentabilidad y acceso al saldo", async () => {
        await expect(card(page, withoutDistributions)).toContainText("Aún no has recibido ningún reparto.");
        await expect(factValue(card(page, withoutDistributions), "Total recibido")).toHaveText(eur(0));
        await expect(page.getByText(NOTICE, { exact: true })).toBeVisible();
        for (const width of [375, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          await expect(card(page, distributed).getByRole("table", { name: "Repartos recibidos", exact: true })).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        }
        await page.getByRole("link", { name: "«Mi saldo»", exact: true }).click();
        await expectWalletBalance(page, fixture.availableCents, 0);
      });

      await test.step("US08.3 CA1 · El promotor como inversor ve su parte, no el importe total repartido ni la parte ajena", async () => {
        await logoutThroughUi(page);
        await loginThroughUi(page, promoter);
        await openMySpaceSection(page, "Mis inversiones");
        await expect(factValue(card(page, distributed), "Total recibido")).toHaveText(eur(sum(fixture.promoterShares)));
        const promoterResponse = await page.request.get("/api/me/commitments");
        expect(promoterResponse.status()).toBe(200);
        const own = await promoterResponse.json() as Investments;
        expect(own.investments.find((item) => item.opportunity.title === distributed)!.distributions.map((item) => item.amount_cents)).toEqual(fixture.promoterShares);
        await expect(summary(page).getByRole("definition")).toHaveText([eur(40_000), eur(sum(fixture.promoterShares)), eur(0)]);
      });

      await test.step("US08.3 CA3 · Otra cuenta conserva sus reservas y no ve estas inversiones ni sus repartos", async () => {
        await logoutThroughUi(page);
        await loginThroughUi(page, SEEDED_PROMOTER);
        await openMySpaceSection(page, "Mis inversiones");
        await expect(card(page, distributed)).toHaveCount(0);
        await expect(card(page, withoutDistributions)).toHaveCount(0);
        await expect(page.getByRole("region", { name: "Repartos recibidos", exact: true })).toHaveCount(0);
        await expect(page.getByText(NOTICE, { exact: true })).toHaveCount(0);
        await openMyBalance(page);
        await expectWalletBalance(page, 300_000, 500_000);
      });
    });
  });
};
