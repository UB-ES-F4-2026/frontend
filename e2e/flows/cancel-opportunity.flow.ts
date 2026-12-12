import { expect, test, type Page } from "@playwright/test";
import { createAccount, loginThroughUi, uniqueSuffix } from "../support/accounts";
import { expectWalletBalance, openMyBalance } from "../support/pages";
import { PNG_1X1, openMyOpportunities } from "../support/wizard";

// Cancel·lació d'una oportunitat pròpia (US06.2, tasca #125). Cada intent registra la seva entitat
// promotora, amb saldo propi, i hi crea les oportunitats per l'API de creació: queden pendents de
// revisió i, sense aportacions d'altres comptes, són gestionables.
//
// Una oportunitat creada per un flux no es pot publicar (encara no hi ha cap ruta d'aprovació), de
// manera que el bloqueig per aportacions externes (c3, c14) i la sortida del catàleg (c9) es proven
// a la integració del backend; vegeu docs/qa/TRACEABILITY.md.

const BALANCE_CENTS = 1_000_000;

async function createOpportunity(page: Page, title: string, initialContributionCents: number | null) {
  const metadata = {
    type: "real_estate",
    title,
    description: "Oportunidad de prueba para comprobar la cancelación.",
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

const card = (page: Page, title: string) => page.getByRole("article", { name: title });
const cancelButton = (page: Page, title: string) => card(page, title).getByRole("button", { name: "Cancelar oportunidad" });
const dialog = (page: Page) => page.getByRole("alertdialog", { name: "Cancelar oportunidad" });

async function newPromoter(page: Page) {
  const account = await createAccount(page, "cancelar", {
    balanceCents: BALANCE_CENTS,
    promotingEntity: { legal_name: `Promotora Cancelación ${uniqueSuffix()} SL`, founding_year: 2016, location: "Girona" },
  });
  await loginThroughUi(page, account);
  return account;
}

export function registerCancelOpportunityFlow() {
  test.describe("US06.2 · Cancelar oportunidad", () => {
    test(
      "l'entitat cancel·la oportunitats pròpies i els seus imports tornen al saldo disponible",
      { tag: "@smoke" },
      async ({ page }) => {
        test.setTimeout(90_000);
        await newPromoter(page);
        const suffix = uniqueSuffix();
        const withContribution = `Cancelación con aportación ${suffix}`;
        const withoutAmounts = `Cancelación sin importes ${suffix}`;
        const created = await createOpportunity(page, withContribution, 500_000);
        await createOpportunity(page, withoutAmounts, null);

        await test.step("US06.2 c1–c2 · L'oportunitat pendent amb l'aportació inicial pròpia ofereix «Editar» i «Cancelar oportunidad»", async () => {
          await openMyOpportunities(page);
          await expect(card(page, withContribution).getByRole("link", { name: "Editar" })).toBeVisible();
          await expect(cancelButton(page, withContribution)).toBeVisible();
          await expect(cancelButton(page, withoutAmounts)).toBeVisible();
        });

        await test.step("US06.2 c7 · El diàleg mostra el títol, el nom, la pregunta i «Volver» / «Confirmar cancelación»", async () => {
          await cancelButton(page, withContribution).click();
          await expect(dialog(page).getByRole("heading", { name: "Cancelar oportunidad" })).toBeVisible();
          await expect(dialog(page).getByText(withContribution, { exact: true })).toBeVisible();
          await expect(dialog(page).getByText("¿Seguro que quieres cancelar esta oportunidad?")).toBeVisible();
          await expect(dialog(page).getByRole("button", { name: "Volver" })).toBeEnabled();
          await expect(dialog(page).getByRole("button", { name: "Confirmar cancelación" })).toBeEnabled();
        });

        await test.step("US06.2 c8 · «Volver» i Escape tornen a la llista sense canviar l'oportunitat ni el saldo", async () => {
          await dialog(page).getByRole("button", { name: "Volver" }).click();
          await expect(dialog(page)).toBeHidden();
          await cancelButton(page, withContribution).click();
          await expect(dialog(page)).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(dialog(page)).toBeHidden();
          await expect(cancelButton(page, withContribution)).toBeVisible();
          await openMyBalance(page);
          await expectWalletBalance(page, BALANCE_CENTS - 500_000, 500_000);
        });

        await test.step("US06.2 c9 · En confirmar, es cancel·la, s'avisa i els 5.000,00 € tornen al saldo disponible", async () => {
          await openMyOpportunities(page);
          await cancelButton(page, withContribution).click();
          await dialog(page).getByRole("button", { name: "Confirmar cancelación" }).click();
          await expect(page.getByRole("status").filter({ hasText: "Oportunidad cancelada correctamente." })).toBeVisible();
          await expect(dialog(page)).toBeHidden();
          await expect(card(page, withContribution)).toHaveCount(0);
          // Ja no es pot consultar ni rebre aportacions: el detall deixa d'existir.
          expect((await page.request.get(`/api/opportunities/${created.id}`)).status()).toBe(404);
          await openMyBalance(page);
          await expectWalletBalance(page, BALANCE_CENTS, 0);
        });

        await test.step("US06.2 c10 · Sense imports compromesos, la cancel·la sense canviar el saldo", async () => {
          await openMyOpportunities(page);
          await cancelButton(page, withoutAmounts).click();
          await expect(dialog(page).getByText("El importe comprometido volverá a tu saldo disponible.")).toHaveCount(0);
          await dialog(page).getByRole("button", { name: "Confirmar cancelación" }).click();
          await expect(page.getByRole("status").filter({ hasText: "Oportunidad cancelada correctamente." })).toBeVisible();
          await expect(card(page, withoutAmounts)).toHaveCount(0);
          await openMyBalance(page);
          await expectWalletBalance(page, BALANCE_CENTS, 0);
        });
      },
    );

    test("no es pot cancel·lar una oportunitat d'una altra entitat ni una que ja no és gestionable", async ({ page, browser }) => {
      test.setTimeout(90_000);
      await newPromoter(page);
      const title = `Cancelación concurrente ${uniqueSuffix()}`;
      const created = await createOpportunity(page, title, 100_000);

      await test.step("US06.2 c11 · Una altra entitat no la veu ni la pot cancel·lar", async () => {
        const otherContext = await browser.newContext();
        try {
          const other = await otherContext.newPage();
          await newPromoter(other);
          await openMyOpportunities(other);
          await expect(card(other, title)).toHaveCount(0);
          const attempt = await other.request.post(`/api/opportunities/${created.id}/cancel`);
          expect(attempt.status()).toBe(404);
        } finally {
          await otherContext.close();
        }
        await openMyOpportunities(page);
        await expect(cancelButton(page, title)).toBeVisible();
      });

      await test.step("US06.2 c12 · Si deixa de ser gestionable amb el diàleg obert, no es completa ni es torna a abonar", async () => {
        await cancelButton(page, title).click();
        await expect(dialog(page)).toBeVisible();
        // Mentrestant es cancel·la per una altra via (una altra pestanya de la mateixa entitat).
        expect((await page.request.post(`/api/opportunities/${created.id}/cancel`)).ok()).toBe(true);
        await dialog(page).getByRole("button", { name: "Confirmar cancelación" }).click();
        await expect(dialog(page).getByRole("alert")).toHaveText("Esta oportunidad ya no se puede modificar o cancelar.");
        await expect(dialog(page).getByRole("button", { name: "Confirmar cancelación" })).toBeDisabled();
        await expect(page.getByText("Oportunidad cancelada correctamente.")).toHaveCount(0);
        await dialog(page).getByRole("button", { name: "Volver" }).click();
        await expect(card(page, title)).toHaveCount(0);
        // Els 1.000,00 € només han tornat una vegada.
        await openMyBalance(page);
        await expectWalletBalance(page, BALANCE_CENTS, 0);
      });
    });
  });
}
