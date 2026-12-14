import { expect, test, type Page } from "@playwright/test";
import { createAccount, loginThroughUi, mainNav, uniqueSuffix } from "../support/accounts";
import { openMySpace } from "../support/my-space";
import {
  catalogCard,
  catalogResponse,
  expectWalletBalance,
  openMyBalance,
  openOpportunityFromCatalog,
  searchCatalog,
} from "../support/pages";
import { SEEDED_MODERATOR } from "../support/seed";
import { PNG_1X1, openMyOpportunities } from "../support/wizard";

// Revisió de les oportunitats pendents (US07.1). Cada intent registra la seva entitat promotora, amb
// saldo propi, i hi crea les oportunitats per l'API de creació: neixen pendents de revisió. La
// moderadora del seed només decideix sobre aquestes oportunitats, mai sobre les del seed.
//
// La llista buida (c2) i els errors de càrrega i de desar (c11) depenen de l'estat global o d'una
// fallada del backend: es proven a la integració del frontend. El termini vençut (c10) és de
// rellotge: integració del frontend i del backend. Vegeu docs/qa/TRACEABILITY.md.

const BALANCE_CENTS = 1_000_000;
const APPROVED_CONTRIBUTION = 200_000;
const REJECTED_CONTRIBUTION = 300_000;

async function createOpportunity(page: Page, title: string, initialContributionCents: number | null) {
  const metadata = {
    type: "real_estate",
    title,
    description: "Oportunidad de prueba para comprobar la revisión.",
    location: { municipality: "Girona", province: "Girona", country: "España" },
    target_amount_cents: 10_000_000,
    minimum_contribution_cents: 10_000,
    deadline: new Date(Date.UTC(new Date().getFullYear() + 1, 5, 30, 10)).toISOString(),
    initial_contribution_cents: initialContributionCents,
    real_estate: {
      purpose: "acquisition", intended_use: "sale", asset_type: "land", surface_m2: 150,
      planned_housing_units: null, estimated_works_end: null, estimated_rental_start: null,
      public_latitude: null, public_longitude: null,
    },
  };
  const response = await page.request.post("/api/opportunities", {
    multipart: {
      metadata: JSON.stringify(metadata),
      images: { name: "portada.png", mimeType: "image/png", buffer: PNG_1X1 },
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as { id: number };
}

const table = (page: Page) => page.getByRole("table", { name: "Pendientes de revisión" });
const row = (page: Page, title: string) =>
  table(page).getByRole("row").filter({ has: page.getByRole("button", { name: title, exact: true }) });
const confirmation = (page: Page, name: "Aprobar oportunidad" | "Rechazar oportunidad") =>
  page.getByRole("alertdialog", { name });
const myCard = (page: Page, title: string) => page.getByRole("article", { name: title });

async function openPendingReviews(moderator: Page) {
  await moderator.getByRole("link", { name: /^Pendientes de revisión/ }).first().click();
  await expect(moderator.getByRole("heading", { level: 1, name: "Pendientes de revisión" })).toBeVisible();
}

async function decide(moderator: Page, title: string, decision: "Aprobar" | "Rechazar") {
  await row(moderator, title).getByRole("button", { name: decision, exact: true }).click();
  const dialog = confirmation(moderator, decision === "Aprobar" ? "Aprobar oportunidad" : "Rechazar oportunidad");
  await dialog.getByRole("button", { name: decision === "Aprobar" ? "Aprobar y publicar" : "Rechazar oportunidad" }).click();
  await expect(dialog).toBeHidden();
}

export function registerReviewOpportunitiesFlow() {
  test.describe("US07.1 · Revisar y aprobar oportunidades", () => {
    test(
      "la moderadora consulta, aprova i rebutja les propostes d'una entitat, i resol els conflictes",
      { tag: "@smoke" },
      async ({ page, browser, baseURL }) => {
        test.setTimeout(180_000);
        const suffix = uniqueSuffix();
        const legalName = `Promotora Revisión ${suffix} SL`;
        const toApprove = `Revisión aprobada ${suffix}`;
        const toReject = `Revisión rechazada ${suffix}`;
        const resolvedMeanwhile = `Revisión cancelada al decidir ${suffix}`;
        const changed = `Revisión modificada ${suffix}`;
        const cancelledBefore = `Revisión cancelada antes ${suffix}`;

        // L'entitat promotora (`page`) crea les seves propostes; dues amb aportació inicial.
        const promoter = await createAccount(page, "revision", {
          balanceCents: BALANCE_CENTS,
          promotingEntity: { legal_name: legalName, founding_year: 2016, location: "Girona" },
        });
        await loginThroughUi(page, promoter);
        const approved = await createOpportunity(page, toApprove, APPROVED_CONTRIBUTION);
        const rejected = await createOpportunity(page, toReject, REJECTED_CONTRIBUTION);
        const resolved = await createOpportunity(page, resolvedMeanwhile, null);
        const edited = await createOpportunity(page, changed, null);
        const cancelled = await createOpportunity(page, cancelledBefore, null);
        expect((await page.request.post(`/api/opportunities/${cancelled.id}/cancel`)).ok()).toBe(true);

        // La moderadora treballa en un altre navegador, amb la seva sessió.
        const moderatorContext = await browser.newContext({ baseURL });
        const moderator = await moderatorContext.newPage();
        try {
          await loginThroughUi(moderator, SEEDED_MODERATOR);

          await test.step("US07.1 c1 · Des de «Mi espacio» i el panell, cada pendent té una fila amb «Aprobar» i «Rechazar»", async () => {
            await openMySpace(moderator);
            await moderator.getByRole("link", { name: /^Panel de moderación/ }).click();
            await expect(moderator.getByRole("heading", { level: 1, name: "Panel de moderación" })).toBeVisible();
            await openPendingReviews(moderator);
            await expect(
              moderator.getByText("Revisa las oportunidades propuestas por las entidades promotoras antes de su publicación."),
            ).toBeVisible();
            await expect(table(moderator).getByRole("columnheader")).toHaveText([
              "Oportunidad", "Tipo de activo", "Entidad promotora", "Acciones",
            ]);
            for (const title of [toApprove, toReject, resolvedMeanwhile, changed]) {
              const current = row(moderator, title);
              await expect(current.getByRole("cell").nth(1)).toHaveText("Inmobiliaria");
              await expect(current.getByRole("cell").nth(2)).toHaveText(legalName);
              await expect(current.getByRole("button", { name: "Aprobar", exact: true })).toBeEnabled();
              await expect(current.getByRole("button", { name: "Rechazar", exact: true })).toBeEnabled();
            }
            // La que l'entitat ja ha cancel·lat no hi és.
            await expect(row(moderator, cancelledBefore)).toHaveCount(0);
          });

          await test.step("US07.1 c3 · El nom obre la fitxa superposada només de consulta i en tancar-la es torna a la llista", async () => {
            // També es comprova el layout real en mòbil: la taula es desplaça dins de la seva targeta.
            for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
              await moderator.setViewportSize(viewport);
              await moderator.getByRole("button", { name: toApprove, exact: true }).click();
              const modal = moderator.getByRole("dialog", { name: "Detalle de la oportunidad" });
              await expect(modal.getByRole("heading", { level: 1, name: toApprove })).toBeVisible();
              await expect(modal.getByRole("button", { name: /Quiero invertir|Guardar|Aprobar|Rechazar/ })).toHaveCount(0);
              await expect(moderator).toHaveURL(/\/moderation\/reviews$/);
              await modal.getByRole("button", { name: "Cerrar detalle" }).click();
              await expect(modal).toBeHidden();
              await expect(row(moderator, toApprove)).toBeVisible();
              expect(await moderator.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            }
            await moderator.setViewportSize({ width: 1280, height: 800 });
          });

          await test.step("US07.1 c4 · Cada botó demana confirmació amb el seu text i «Cancelar» la deixa pendent", async () => {
            await row(moderator, toApprove).getByRole("button", { name: "Aprobar", exact: true }).click();
            const approval = confirmation(moderator, "Aprobar oportunidad");
            await expect(approval.getByText(`¿Quieres aprobar "${toApprove}" y publicarla en el catálogo?`, { exact: true })).toBeVisible();
            await expect(approval.getByRole("button", { name: "Aprobar y publicar" })).toBeEnabled();
            await approval.getByRole("button", { name: "Cancelar" }).click();
            await expect(approval).toBeHidden();

            await row(moderator, toReject).getByRole("button", { name: "Rechazar", exact: true }).click();
            const rejection = confirmation(moderator, "Rechazar oportunidad");
            await expect(
              rejection.getByText(`¿Quieres rechazar "${toReject}"? La oportunidad no se publicará en el catálogo.`, { exact: true }),
            ).toBeVisible();
            await expect(rejection.getByRole("button", { name: "Rechazar oportunidad" })).toBeEnabled();
            await rejection.getByRole("button", { name: "Cancelar" }).click();
            await expect(rejection).toBeHidden();

            await expect(row(moderator, toApprove)).toBeVisible();
            await expect(row(moderator, toReject)).toBeVisible();
          });

          await test.step("US07.1 c5 · En aprovar, surt de la llista i es publica amb l'aportació inicial comptada una sola vegada", async () => {
            await decide(moderator, toApprove, "Aprobar");
            await expect(moderator.getByRole("status").filter({ hasText: "Oportunidad aprobada y publicada correctamente." })).toBeVisible();
            await expect(row(moderator, toApprove)).toHaveCount(0);

            const detail = await openOpportunityFromCatalog(page, toApprove);
            expect(detail.id).toBe(approved.id);
            expect(detail.committed_cents).toBe(APPROVED_CONTRIBUTION);
            await openMyOpportunities(page);
            await expect(myCard(page, toApprove).getByText("En financiación", { exact: true })).toBeVisible();
            await openMyBalance(page);
            await expectWalletBalance(
              page,
              BALANCE_CENTS - APPROVED_CONTRIBUTION - REJECTED_CONTRIBUTION,
              APPROVED_CONTRIBUTION + REJECTED_CONTRIBUTION,
            );
          });

          await test.step("US07.1 c6 · En rebutjar, surt de la llista, no es publica i l'aportació inicial torna al saldo disponible", async () => {
            await decide(moderator, toReject, "Rechazar");
            await expect(moderator.getByRole("status").filter({ hasText: "Oportunidad rechazada correctamente." })).toBeVisible();
            await expect(row(moderator, toReject)).toHaveCount(0);

            expect((await page.request.get(`/api/opportunities/${rejected.id}`)).status()).toBe(404);
            await catalogResponse(page, () => mainNav(page).getByRole("link", { name: "Oportunidades", exact: true }).click());
            const { items } = await searchCatalog(page, toReject);
            expect(items.some((item) => item.id === rejected.id)).toBe(false);
            await expect(catalogCard(page, toReject)).toHaveCount(0);
            await openMyOpportunities(page);
            const card = myCard(page, toReject);
            await expect(card.getByText("Rechazada", { exact: true })).toBeVisible();
            await expect(card.getByRole("link")).toHaveCount(0);
            await expect(card.getByRole("button", { name: "Cancelar oportunidad" })).toHaveCount(0);
            await openMyBalance(page);
            await expectWalletBalance(page, BALANCE_CENTS - APPROVED_CONTRIBUTION, APPROVED_CONTRIBUTION);
          });

          await test.step("US07.1 c7 · En tornar al panell, ja no compten ni surten a «Actividades pendientes», i l'indicador ho reflecteix", async () => {
            const summaryResponse = moderator.waitForResponse((response) => new URL(response.url()).pathname === "/api/moderation/summary");
            await moderator.getByRole("link", { name: "Volver al panel" }).click();
            const response = await summaryResponse;
            expect(response.status()).toBe(200);
            const summary = (await response.json()) as {
              pending_review_count: number;
              pending_acquisitions_count: number;
              activities: { opportunity_id: number }[];
            };
            expect(summary.activities.some((activity) => [approved.id, rejected.id].includes(activity.opportunity_id))).toBe(false);
            await expect(
              moderator.getByRole("link", { name: new RegExp(`^Pendientes de revisión\\s*${summary.pending_review_count}$`) }),
            ).toBeVisible();
            const activities = moderator.getByRole("region", { name: "Actividades pendientes" });
            await expect(activities.getByText(toApprove, { exact: true })).toHaveCount(0);
            await expect(activities.getByText(toReject, { exact: true })).toHaveCount(0);

            // L'indicador de «Mi espacio» compta les revisions i les adquisicions pendents.
            const indicatorResponse = moderator.waitForResponse((answer) => new URL(answer.url()).pathname === "/api/moderation/summary");
            await openMySpace(moderator);
            const indicator = (await (await indicatorResponse).json()) as typeof summary;
            const pending = indicator.pending_review_count + indicator.pending_acquisitions_count > 0;
            await expect(moderator.getByRole("link", { name: /^Panel de moderación/ })).toHaveAccessibleName(
              pending ? "Panel de moderación (hay actividades pendientes)" : "Panel de moderación",
            );
          });

          await test.step("US07.1 c8 · Si l'entitat la cancel·la mentre es decideix, s'avisa, es conserva la cancel·lació i surt de la llista", async () => {
            await moderator.getByRole("link", { name: /^Panel de moderación/ }).click();
            await openPendingReviews(moderator);
            await row(moderator, resolvedMeanwhile).getByRole("button", { name: "Aprobar", exact: true }).click();
            const approval = confirmation(moderator, "Aprobar oportunidad");
            await expect(approval).toBeVisible();
            // Mentrestant l'entitat la cancel·la.
            expect((await page.request.post(`/api/opportunities/${resolved.id}/cancel`)).ok()).toBe(true);
            await approval.getByRole("button", { name: "Aprobar y publicar" }).click();
            await expect(moderator.getByRole("alert").filter({ hasText: "Esta oportunidad ya no está pendiente de revisión." })).toBeVisible();
            await expect(row(moderator, resolvedMeanwhile)).toHaveCount(0);
            // No s'ha publicat: la cancel·lació es conserva i ja no surt a «Mis oportunidades».
            expect((await page.request.get(`/api/opportunities/${resolved.id}`)).status()).toBe(404);
            await openMyOpportunities(page);
            await expect(myCard(page, resolvedMeanwhile)).toHaveCount(0);
          });

          await test.step("US07.1 c9 · Si l'entitat l'edita després de consultar-la, s'avisa, continua pendent i la llista s'actualitza", async () => {
            await expect(row(moderator, changed)).toBeVisible();
            const edit = await page.request.patch(`/api/opportunities/${edited.id}`, {
              multipart: { metadata: JSON.stringify({ description: "Descripción revisada por la entidad durante la revisión." }) },
            });
            expect(edit.status(), await edit.text()).toBe(200);

            await decide(moderator, changed, "Rechazar");
            await expect(
              moderator.getByRole("alert").filter({ hasText: "La oportunidad ha cambiado. Revisa los datos antes de continuar." }),
            ).toBeVisible();
            await expect(row(moderator, changed)).toBeVisible();

            // La llista ja porta la versió nova: la decisió següent es desa.
            await decide(moderator, changed, "Rechazar");
            await expect(moderator.getByRole("status").filter({ hasText: "Oportunidad rechazada correctamente." })).toBeVisible();
            await expect(row(moderator, changed)).toHaveCount(0);
          });
        } finally {
          await moderatorContext.close();
        }
      },
    );

    test("US07.1 c12 · Sense sessió o sense rol de moderador no hi ha accés ni missatge de permisos", async ({ page }) => {
      await page.goto("/moderation/reviews");
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole("heading", { name: "Pendientes de revisión" })).toHaveCount(0);

      const account = await createAccount(page, "sin.moderacion");
      await loginThroughUi(page, account);
      await page.goto("/moderation/reviews");
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { name: /Encuentra tu próxima/ })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Pendientes de revisión" })).toHaveCount(0);
      await expect(page.getByText("No tienes permisos para acceder a esta sección.")).toHaveCount(0);
      expect((await page.request.get("/api/moderation/opportunities/pending")).status()).toBe(403);

      // Navegant per «Mi espacio» tampoc hi ha cap accés a la moderació.
      await openMySpace(page);
      await expect(page.getByRole("heading", { level: 1, name: "Mi espacio" })).toBeVisible();
      await expect(page.getByRole("link", { name: /Panel de moderación/ })).toHaveCount(0);
    });
  });
}
