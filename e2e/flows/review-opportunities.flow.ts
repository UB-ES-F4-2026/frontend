import { expect, test, type Page } from "@playwright/test";
import { createAccount, loginThroughUi, mainNav, uniqueSuffix } from "../support/accounts";
import { openMySpace } from "../support/my-space";
import { catalogResponse, expectWalletBalance, openMyBalance } from "../support/pages";
import { SEEDED_INVESTOR, SEEDED_MODERATOR } from "../support/seed";
import { PNG_1X1, openMyOpportunities } from "../support/wizard";

const BALANCE = 1_000_000;
const APPROVED_INITIAL = 200_000;
const REJECTED_INITIAL = 300_000;

// Preparació per les rutes públiques de producció. Cada intent té entitat, saldo i propostes
// propis; la moderadora només decideix aquestes propostes, mai les oportunitats del seed.
async function propose(page: Page, type: "real_estate" | "equity", title: string, initialContribution: number | null = null) {
  const metadata = {
    type, title, description: "Proposta pròpia per comprovar la revisió i el saldo del promotor.",
    location: { municipality: "Girona", province: "Girona", country: "España" },
    target_amount_cents: 10_000_000, minimum_contribution_cents: 10_000,
    initial_contribution_cents: initialContribution,
    deadline: new Date(Date.UTC(new Date().getFullYear() + 1, 5, 30, 10)).toISOString(),
    ...(type === "equity"
      ? { business: { sector: "technology", phase: "growth", pre_investment_valuation_cents: 100_000_000 } }
      : { real_estate: {
        purpose: "acquisition", intended_use: "sale", asset_type: "land", surface_m2: 150,
        planned_housing_units: null, estimated_works_end: null, estimated_rental_start: null,
        public_latitude: null, public_longitude: null,
      } }),
  };
  const response = await page.request.post("/api/opportunities", { multipart: {
    metadata: JSON.stringify(metadata), images: { name: "portada.png", mimeType: "image/png", buffer: PNG_1X1 },
  } });
  expect(response.status(), await response.text()).toBe(201);
  return await response.json() as { id: number };
}

const reviewsTable = (page: Page) => page.getByRole("table", { name: "Pendientes de revisión" });
const reviewRow = (page: Page, title: string) => reviewsTable(page).getByRole("row").filter({
  has: page.getByRole("button", { name: title, exact: true }),
});

// Comprova la publicació d'una proposta concreta, sense confondre'n la cerca amb la lectura inicial.
async function searchReviewed(page: Page, title: string) {
  await expect(page.getByRole("heading", { level: 1, name: "Oportunidades", exact: true })).toBeVisible();
  await page.getByLabel("Buscar por nombre").fill(title);
  return catalogResponse(page, () => page.getByRole("button", { name: "Buscar", exact: true }).click(),
    (url) => url.searchParams.get("name") === title);
}

export const registerReviewOpportunitiesFlow = () => {
  test.describe("US07.1 · Revisar i decidir propostes pròpies del flux", () => {
    for (const type of ["real_estate", "equity"] as const) {
      test(`aprovar i rebutjar ${type}: catàleg, cartera, saldo i panell`, { tag: "@smoke" }, async ({ page, browser }) => {
        test.setTimeout(90_000);
        const suffix = uniqueSuffix();
        const approvedTitle = `Aprovació ${type} ${suffix}`;
        const rejectedTitle = `Rebuig ${type} ${suffix}`;
        const legalName = `Promotora Revisió ${suffix} SL`;
        await loginThroughUi(page, await createAccount(page, "revisio", {
          balanceCents: BALANCE, promotingEntity: { legal_name: legalName },
        }));
        const approved = await propose(page, type, approvedTitle, APPROVED_INITIAL);
        const rejected = await propose(page, type, rejectedTitle, REJECTED_INITIAL);
        await openMyBalance(page);
        await expectWalletBalance(page, BALANCE - APPROVED_INITIAL - REJECTED_INITIAL, APPROVED_INITIAL + REJECTED_INITIAL);

        const moderatorContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
        const moderator = await moderatorContext.newPage();
        const decisions: string[] = [];
        moderator.on("request", (request) => {
          const path = new URL(request.url()).pathname;
          if (request.method() === "POST" && /\/moderation\/opportunities\/\d+\/(approve|reject)$/.test(path)) decisions.push(path);
        });
        try {
          await test.step("US07.1 #177 CA1–CA2 · Accés des del panell, columnes, tipus i entitat", async () => {
            await loginThroughUi(moderator, SEEDED_MODERATOR);
            await openMySpace(moderator);
            await moderator.getByRole("link", { name: /^Panel de moderación/ }).click();
            await expect(moderator.getByRole("link", { name: /Campañas fallidas/ })).toHaveCount(0);
            await moderator.getByRole("link", { name: /^Pendientes de revisión/ }).first().click();
            await expect(moderator.getByRole("heading", { level: 1, name: "Pendientes de revisión" })).toBeVisible();
            await expect(moderator.getByText("Revisa las oportunidades propuestas por las entidades promotoras antes de su publicación.")).toBeVisible();
            await expect(reviewsTable(moderator).getByRole("columnheader")).toHaveText([
              "Oportunidad", "Tipo de activo", "Entidad promotora", "Acciones",
            ]);
            for (const title of [approvedTitle, rejectedTitle]) {
              await expect(reviewRow(moderator, title).getByText(legalName, { exact: true })).toBeVisible();
              await expect(reviewRow(moderator, title).getByRole("cell").nth(1)).toHaveText(type === "equity" ? "Empresarial" : "Inmobiliaria");
            }
          });

          await test.step("US07.1 #177 CA3 · Fitxa només de consulta i retorn al mateix punt, en mòbil i escriptori", async () => {
            for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
              await moderator.setViewportSize(viewport);
              const titleButton = reviewRow(moderator, approvedTitle).getByRole("button", { name: approvedTitle, exact: true });
              await titleButton.scrollIntoViewIfNeeded();
              const position = await moderator.evaluate(() => window.scrollY);
              await titleButton.click();
              const modal = moderator.getByRole("dialog", { name: "Detalle de la oportunidad" });
              await expect(modal.getByRole("heading", { level: 1, name: approvedTitle })).toBeVisible();
              await expect(modal.getByRole("button", { name: /Quiero invertir|Guardar|Aprobar|Rechazar/ })).toHaveCount(0);
              await expect(modal.getByRole("link", { name: "Volver a oportunidades" })).toHaveCount(0);
              await moderator.keyboard.press("Escape");
              await expect(modal).toBeHidden();
              await expect(moderator).toHaveURL(/\/moderation\/reviews$/);
              await expect.poll(async () => Math.abs(await moderator.evaluate(() => window.scrollY) - position)).toBeLessThanOrEqual(2);
              expect(await moderator.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            }
          });

          await test.step("US07.1 #177 CA4–CA6 · Confirmacions, cancel·lació i decisions persistides una sola vegada", async () => {
            await moderator.setViewportSize(type === "equity" ? { width: 375, height: 812 } : { width: 1280, height: 800 });
            for (const [title, opportunity, action, confirm, question, result] of [
              [approvedTitle, approved, "Aprobar", "Aprobar y publicar", `¿Quieres aprobar "${approvedTitle}" y publicarla en el catálogo?`, "Oportunidad aprobada y publicada correctamente."],
              [rejectedTitle, rejected, "Rechazar", "Rechazar oportunidad", `¿Quieres rechazar "${rejectedTitle}"? La oportunidad no se publicará en el catálogo.`, "Oportunidad rechazada correctamente."],
            ] as const) {
              const before = decisions.length;
              await reviewRow(moderator, title).getByRole("button", { name: action, exact: true }).click();
              const dialog = moderator.getByRole("alertdialog");
              await expect(dialog.getByText(question, { exact: true })).toBeVisible();
              await expect(dialog.getByText(legalName, { exact: true })).toBeVisible();
              await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
              await expect(dialog).toBeHidden();
              expect(decisions).toHaveLength(before);
              await expect(reviewRow(moderator, title)).toHaveCount(1);

              await reviewRow(moderator, title).getByRole("button", { name: action, exact: true }).click();
              const path = `/api/moderation/opportunities/${opportunity.id}/${action === "Aprobar" ? "approve" : "reject"}`;
              const responsePromise = moderator.waitForResponse((response) => new URL(response.url()).pathname === path && response.request().method() === "POST");
              await dialog.getByRole("button", { name: confirm, exact: true }).click();
              expect((await responsePromise).status()).toBe(200);
              await expect(moderator.getByRole("status").filter({ hasText: result })).toBeVisible();
              await expect(reviewRow(moderator, title)).toHaveCount(0);
              expect(decisions.filter((item) => item === path)).toHaveLength(1);
            }
          });

          await test.step("US07.1 #177 CA10 · Tornada al panell: recompte actual i activitats resoltes absents", async () => {
            const responsePromise = moderator.waitForResponse((response) => new URL(response.url()).pathname === "/api/moderation/summary");
            await moderator.getByRole("link", { name: "Volver al panel" }).click();
            const response = await responsePromise;
            expect(response.status()).toBe(200);
            const summary = await response.json() as { pending_review_count: number };
            await expect(moderator.getByRole("link", { name: /^Pendientes de revisión/ }).first()).toHaveText(new RegExp(`Pendientes de revisión\\s*${summary.pending_review_count}$`));
            const activities = moderator.getByRole("region", { name: "Actividades pendientes" });
            await expect(activities.getByText(approvedTitle, { exact: true })).toHaveCount(0);
            await expect(activities.getByText(rejectedTitle, { exact: true })).toHaveCount(0);
            const indicatorResponse = moderator.waitForResponse((answer) => new URL(answer.url()).pathname === "/api/moderation/summary");
            await openMySpace(moderator);
            const indicator = await (await indicatorResponse).json() as { pending_review_count: number; pending_acquisitions_count: number };
            await expect(moderator.getByRole("link", { name: /^Panel de moderación/ })).toHaveAccessibleName(
              indicator.pending_review_count + indicator.pending_acquisitions_count > 0
                ? "Panel de moderación (hay actividades pendientes)" : "Panel de moderación",
            );
          });

          await test.step("US07.1 #177 CA12 i backend #188 CA5–CA6 · Cartera, reserva conservada i retorn del rebuig", async () => {
            await openMyOpportunities(page);
            const approvedCard = page.getByRole("article", { name: approvedTitle, exact: true });
            const rejectedCard = page.getByRole("article", { name: rejectedTitle, exact: true });
            await expect(approvedCard.getByText("En financiación", { exact: true })).toBeVisible();
            await expect(rejectedCard.getByText("Rechazada", { exact: true })).toBeVisible();
            await expect(rejectedCard.getByRole("link")).toHaveCount(0);
            await expect(rejectedCard.getByRole("button")).toHaveCount(0);
            await openMyBalance(page);
            await expectWalletBalance(page, BALANCE - APPROVED_INITIAL, APPROVED_INITIAL);
            await page.reload();
            await expectWalletBalance(page, BALANCE - APPROVED_INITIAL, APPROVED_INITIAL);
          });

          await test.step("US07.1 backend #188 CA5–CA6 · Només l'aprovada és al catàleg públic", async () => {
            await catalogResponse(page, () => mainNav(page).getByRole("link", { name: "Oportunidades", exact: true }).click());
            const published = await searchReviewed(page, approvedTitle);
            expect(published.items.map((item) => item.title)).toEqual([approvedTitle]);
            expect(published.items[0].committed_cents).toBe(APPROVED_INITIAL);
            const rejectedSearch = await searchReviewed(page, rejectedTitle);
            expect(rejectedSearch.items).toEqual([]);
            expect((await page.request.get(`/api/opportunities/${rejected.id}`)).status()).toBe(404);
            await expect(page.getByText("No se encontraron oportunidades que coincidan con los criterios de búsqueda.")).toBeVisible();
          });
        } finally {
          await moderatorContext.close();
        }
      });
    }

    // Casos de cancel·lació i edició durant la revisió aportats al commit compartit 1263641.
    test("US07.1 #177 CA7 · Cancel·lació i edició mentre la moderadora té la llista oberta", async ({ page, browser }) => {
      test.setTimeout(60_000);
      const suffix = uniqueSuffix();
      await loginThroughUi(page, await createAccount(page, "revisio.conflictes", {
        promotingEntity: { legal_name: `Promotora Conflictes ${suffix} SL` },
      }));
      const resolvedTitle = `Cancel·lació durant revisió ${suffix}`;
      const editedTitle = `Edició durant revisió ${suffix}`;
      const cancelledTitle = `Cancel·lació prèvia ${suffix}`;
      const resolved = await propose(page, "real_estate", resolvedTitle);
      const edited = await propose(page, "real_estate", editedTitle);
      const cancelled = await propose(page, "real_estate", cancelledTitle);
      expect((await page.request.post(`/api/opportunities/${cancelled.id}/cancel`)).ok()).toBe(true);
      const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
      const moderator = await context.newPage();
      try {
        await loginThroughUi(moderator, SEEDED_MODERATOR);
        await moderator.goto("/moderation/reviews");
        await expect(reviewRow(moderator, editedTitle)).toHaveCount(1);
        await expect(reviewRow(moderator, cancelledTitle)).toHaveCount(0);

        await test.step("not_pending · Es conserva la cancel·lació i la fila desapareix", async () => {
          await reviewRow(moderator, resolvedTitle).getByRole("button", { name: "Aprobar", exact: true }).click();
          const dialog = moderator.getByRole("alertdialog");
          expect((await page.request.post(`/api/opportunities/${resolved.id}/cancel`)).ok()).toBe(true);
          await dialog.getByRole("button", { name: "Aprobar y publicar" }).click();
          await expect(moderator.getByRole("alert").filter({ hasText: "Esta oportunidad ya no está pendiente de revisión." })).toBeVisible();
          await expect(reviewRow(moderator, resolvedTitle)).toHaveCount(0);
          expect((await page.request.get(`/api/opportunities/${resolved.id}`)).status()).toBe(404);
          await openMyOpportunities(page);
          await expect(page.getByRole("article", { name: resolvedTitle })).toHaveCount(0);
        });

        await test.step("opportunity_changed · La versió obsoleta no decideix i la versió nova sí", async () => {
          const edit = await page.request.patch(`/api/opportunities/${edited.id}`, {
            multipart: { metadata: JSON.stringify({ description: "Descripción revisada durante la revisión de la propuesta." }) },
          });
          expect(edit.status(), await edit.text()).toBe(200);
          const reject = async () => {
            await reviewRow(moderator, editedTitle).getByRole("button", { name: "Rechazar", exact: true }).click();
            await moderator.getByRole("alertdialog").getByRole("button", { name: "Rechazar oportunidad", exact: true }).click();
          };
          await reject();
          await expect(moderator.getByRole("alert").filter({ hasText: "La oportunidad ha cambiado. Revisa los datos antes de continuar." })).toBeVisible();
          await expect(reviewRow(moderator, editedTitle)).toHaveCount(1);
          await reject();
          await expect(moderator.getByRole("status").filter({ hasText: "Oportunidad rechazada correctamente." })).toBeVisible();
          await expect(reviewRow(moderator, editedTitle)).toHaveCount(0);
        });
      } finally {
        await context.close();
      }
    });

    test("US07.1 #177 CA11 · Sense sessió o sense rol no hi ha accés ni contingut", async ({ page }) => {
      await page.goto("/moderation/reviews");
      await expect(page).toHaveURL(/\/login$/);
      expect((await page.request.get("/api/moderation/opportunities/pending")).status()).toBe(401);
      await loginThroughUi(page, SEEDED_INVESTOR);
      await openMySpace(page);
      await expect(page.getByRole("link", { name: /^Panel de moderación/ })).toHaveCount(0);
      await page.goto("/moderation/reviews");
      await expect(page).toHaveURL(/\/$/);
      await expect(reviewsTable(page)).toHaveCount(0);
      await expect(page.getByText("No tienes permisos para acceder a esta sección.")).toHaveCount(0);
      expect((await page.request.get("/api/moderation/opportunities/pending")).status()).toBe(403);
    });
  });
};
