import { expect, test, type Browser, type Page } from "@playwright/test";
import { loginThroughUi } from "../support/accounts";
import { expectWalletBalance, type CatalogItem } from "../support/pages";
import { SEEDED_MODERATOR } from "../support/seed";

// Continua el mateix test que ha finançat la seva bessona: no depèn d'un altre test,
// no consumeix cap bessona addicional i no toca la cartera de referència. Només aquesta
// oportunitat mutable i les seves reserves es completen; la moderadora conserva el seu compte.
export async function checkAcquisitionCompletion(investor: Page, browser: Browser, opportunity: CatalogItem) {
  const context = await browser.newContext({ baseURL: new URL(investor.url()).origin,
    viewport: opportunity.type === "real_estate" ? { width: 375, height: 812 } : { width: 1280, height: 800 } });
  const moderator = await context.newPage();
  const otherTab = await context.newPage();
  const row = (page: Page) => page.getByRole("row").filter({ has: page.getByRole("button", { name: opportunity.title, exact: true }) });
  const modal = (page: Page) => page.getByRole("alertdialog", { name: "Completar adquisición" });
  const open = async (page: Page) => {
    await page.goto("/moderation/acquisitions");
    await row(page).getByRole("button", { name: "Completar adquisición" }).click();
  };
  const check = (page: Page) => modal(page).getByRole("checkbox", { name: "He verificado que la operación externa se ha completado." });
  try {
    await loginThroughUi(moderator, SEEDED_MODERATOR);
    await test.step("US07.2 c5 · Confirmació explícita; cancel·lar no completa l'adquisició", async () => {
      await open(moderator);
      await expect(modal(moderator).getByRole("button", { name: "Confirmar adquisición" })).toBeDisabled();
      await modal(moderator).getByRole("button", { name: "Cancelar" }).click();
      await expect(modal(moderator)).toBeHidden();
      await expect(row(moderator)).toBeVisible();
      await row(moderator).getByRole("button", { name: "Completar adquisición" }).click();
      await check(moderator).check({ force: true });
      // Una altra pestanya conserva el mateix formulari obert abans de la primera compleció.
      await open(otherTab);
      await check(otherTab).check({ force: true });
    });
    await test.step("US07.2 c5–c6 · Compleció real, avís, sortida de la llista i recompte actualitzat", async () => {
      await modal(moderator).getByRole("button", { name: "Confirmar adquisición" }).click();
      await expect(moderator.getByRole("status")).toContainText("La adquisición se ha completado correctamente.");
      await expect(modal(moderator)).toBeHidden();
      await expect(row(moderator)).toHaveCount(0);
      const summaryResponse = moderator.waitForResponse((response) => new URL(response.url()).pathname === "/api/moderation/summary");
      await moderator.getByRole("link", { name: "Volver al panel" }).click();
      const response = await summaryResponse;
      expect(response.status()).toBe(200);
      const summary = await response.json();
      expect(summary.activities.some((activity: { opportunity_id: number }) => activity.opportunity_id === opportunity.id)).toBe(false);
      await expect(moderator.getByRole("link", { name: new RegExp(`^Adquisiciones pendientes\\s*${summary.pending_acquisitions_count}$`) })).toBeVisible();
      // El saldo disponible propi no canvia; es consumeix la reserva de la inversió completada.
      await investor.reload();
      await expectWalletBalance(investor, 0, 0);
      const history = await investor.request.get("/api/me/commitments");
      expect(history.status()).toBe(200);
      const investment = (await history.json()).commitments.find((item: { opportunity: { id: number } }) => item.opportunity.id === opportunity.id);
      expect(investment).toBeDefined();
      expect(investment.completed_at).toBeTruthy();
      expect(investment.can_retire).toBe(false);
    });
    await test.step("US07.2 c7 · La segona pestanya no completa ni descompta una altra vegada", async () => {
      await modal(otherTab).getByRole("button", { name: "Confirmar adquisición" }).click();
      await expect(otherTab.getByRole("alert")).toHaveText("Esta adquisición ya se ha completado.");
      await expect(row(otherTab)).toHaveCount(0);
      await investor.reload();
      await expectWalletBalance(investor, 0, 0);
    });
  } finally { await context.close(); }
}
