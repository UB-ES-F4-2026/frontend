import { test, expect, type Locator, type Page } from "@playwright/test";
import { createAccount, loginThroughUi } from "../support/accounts";
import { eur } from "../support/money";
import { expectWalletBalance, openMyBalance, type CatalogItem } from "../support/pages";
import { factValue, listCards, summary } from "../support/portfolio";
import { MUTABLE, PORTFOLIO, SEEDED_FLOWS_PROMOTER, SEEDED_INVESTOR } from "../support/seed";
import { openMySpaceSection } from "../support/my-space";

const TITLE = MUTABLE.commitmentRetirement;
// Saldo inicial i aportacions del flux: 3.000,00 € − (1.000,00 € + 500,00 € + 1.000,00 €) = 500,00 €
// disponibles, com al criteri 3.
const BALANCE = 300_000;
const FIRST = 100_000;
const SECOND = 50_000;
const THIRD = 100_000;

// Des de la US01.10, «Mis inversiones» és una pestanya de «Mi espacio».
const openMyInvestments = async (page: Page) => {
  await openMySpaceSection(page, "Mis inversiones");
  await expect(page).toHaveURL(/\/my-investments$/);
  await expect(page.getByRole("heading", { level: 1, name: "Mis inversiones" })).toBeVisible();
};

const retireDialog = (page: Page) => page.getByRole("dialog", { name: "Retirar compromiso" });
const retireButton = (scope: Locator) =>
  scope.getByRole("button", { name: "Retirar compromiso" });
const retiredNotice = (page: Page) =>
  page.getByRole("status").filter({ hasText: "Compromiso retirado correctamente" });

// Capital compromès actual de l'oportunitat, llegit de l'API pública del detall. Altres intents
// del mateix flux el poden haver canviat: es comprova sempre en relatiu.
const committedCapital = async (page: Page, id: number) => {
  const response = await page.request.get(`/api/opportunities/${id}`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { committed_cents: number }).committed_cents;
};

export const registerCommitmentRetirementFlow = () => {
  test.describe("Flujo de Retirar un compromiso antes del cierre (US03.2)", () => {
    test(
      "con tres aportaciones retira dos, cancela una retirada y no puede retirar dos veces la misma",
      { tag: "@smoke" },
      async ({ page }) => {
        let opportunityId = 0;
        let thirdId = 0;
        // Les targetes de la mateixa oportunitat, de la més recent a la més antiga.
        const cards = () => listCards(page, "Inversiones");

        await test.step("1. Registrar un usuario con 3.000,00 €, iniciar sesión y comprometer 1.000,00 €, 500,00 € y 1.000,00 € por separado", async () => {
          const account = await createAccount(page, "retirada", { balanceCents: BALANCE });
          await loginThroughUi(page, account);

          const catalog = await page.request.get("/api/opportunities", { params: { name: TITLE } });
          expect(catalog.status()).toBe(200);
          const item = ((await catalog.json()) as CatalogItem[]).find((opportunity) => opportunity.title === TITLE);
          expect(item, `«${TITLE}» en el catálogo`).toBeDefined();
          opportunityId = item!.id;

          // Preparació: el compromís ja té el seu propi flux (US03.1.1); aquí es fa per l'API.
          for (const amount of [FIRST, SECOND, THIRD]) {
            const response = await page.request.post(`/api/opportunities/${opportunityId}/commitments`, {
              data: { amount_cents: amount },
            });
            expect(response.status(), await response.text()).toBe(201);
            thirdId = ((await response.json()) as { commitment: { id: number } }).commitment.id;
          }
        });

        await test.step("US03.2 c1 · Cada aportación retirable muestra «Retirar compromiso» junto a «Tu inversión» y conserva sus datos", async () => {
          await openMyInvestments(page);

          await expect(cards()).toHaveCount(3);
          await expect(summary(page).getByRole("definition")).toHaveText([eur(0), eur(0), eur(FIRST + SECOND + THIRD)]);
          for (const [index, amount] of [THIRD, SECOND, FIRST].entries()) {
            const card = cards().nth(index);
            await expect(card.getByRole("heading", { level: 3 })).toHaveText(TITLE);
            await expect(card.getByText("Inmobiliaria", { exact: true })).toBeVisible();
            await expect(card).toContainText("Comprometida el");
            await expect(card.getByText("En financiación", { exact: true })).toBeVisible();
            await expect(card).toContainText(`de ${eur(50_000_000)}`);
            await expect(factValue(card, "Tu inversión")).toHaveText(eur(amount));
            await expect(retireButton(card)).toBeVisible();
          }
        });

        await test.step("US03.2 c2 · «Retirar compromiso» abre el diálogo con la oportunidad, el importe, el aviso y los botones", async () => {
          await retireButton(cards().nth(2)).click();

          const dialog = retireDialog(page);
          await expect(dialog).toBeVisible();
          await expect(factValue(dialog, "Oportunidad")).toHaveText(TITLE);
          await expect(factValue(dialog, "Importe comprometido")).toHaveText(eur(FIRST));
          await expect(
            dialog.getByText("El importe volverá a tu saldo disponible y dejarás de participar en esta inversión."),
          ).toBeVisible();
          await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeVisible();
          await expect(dialog.getByRole("button", { name: "Confirmar retirada" })).toBeVisible();
        });

        await test.step("US03.2 c5 · «Cancelar» y cerrar el diálogo vuelven a la lista sin cambiar nada", async () => {
          const capital = await committedCapital(page, opportunityId);

          await retireDialog(page).getByRole("button", { name: "Cancelar" }).click();
          await expect(retireDialog(page)).toHaveCount(0);
          await retireButton(cards().nth(2)).click();
          await retireDialog(page).getByRole("button", { name: "Cerrar diálogo" }).click();
          await expect(retireDialog(page)).toHaveCount(0);

          await expect(cards()).toHaveCount(3);
          await expect(summary(page).getByRole("definition")).toHaveText([eur(0), eur(0), eur(FIRST + SECOND + THIRD)]);
          expect(await committedCapital(page, opportunityId)).toBe(capital);
          await openMyBalance(page);
          await expectWalletBalance(page, BALANCE - FIRST - SECOND - THIRD, FIRST + SECOND + THIRD);
        });

        await test.step("US03.2 c3 · Con 500,00 € disponibles, retirar la aportación de 1.000,00 € deja 1.500,00 € y baja el capital de la oportunidad", async () => {
          expect(eur(BALANCE - FIRST - SECOND - THIRD)).toMatch(/^500,00\s€$/);
          const capital = await committedCapital(page, opportunityId);
          await openMyInvestments(page);

          await retireButton(cards().nth(2)).click();
          await retireDialog(page).getByRole("button", { name: "Confirmar retirada" }).click();

          await expect(retiredNotice(page)).toBeVisible();
          await expect(retireDialog(page)).toHaveCount(0);
          await expect(summary(page).getByRole("definition")).toHaveText([eur(0), eur(0), eur(SECOND + THIRD)]);
          await expect(cards()).toHaveCount(2);
          expect(await committedCapital(page, opportunityId)).toBe(capital - FIRST);
          // El progrés de les aportacions que queden ja mostra el capital nou.
          await expect(cards().first()).toContainText(`${eur(capital - FIRST)} de ${eur(50_000_000)}`);

          await openMyBalance(page);
          expect(eur(BALANCE - SECOND - THIRD)).toMatch(/^1\.500,00\s€$/);
          await expectWalletBalance(page, BALANCE - SECOND - THIRD, SECOND + THIRD);
        });

        await test.step("US03.2 c4 · De las dos aportaciones a la misma oportunidad, retirar la de 500,00 € solo devuelve 500,00 € y la de 1.000,00 € sigue comprometida", async () => {
          await openMyInvestments(page);
          await expect(factValue(cards().nth(1), "Tu inversión")).toHaveText(eur(SECOND));

          await retireButton(cards().nth(1)).click();
          await expect(factValue(retireDialog(page), "Importe comprometido")).toHaveText(eur(SECOND));
          await retireDialog(page).getByRole("button", { name: "Confirmar retirada" }).click();

          await expect(retiredNotice(page)).toBeVisible();
          await expect(cards()).toHaveCount(1);
          await expect(factValue(cards().first(), "Tu inversión")).toHaveText(eur(THIRD));
          await expect(retireButton(cards().first())).toBeVisible();
          await expect(summary(page).getByRole("definition")).toHaveText([eur(0), eur(0), eur(THIRD)]);

          await openMyBalance(page);
          await expectWalletBalance(page, BALANCE - THIRD, THIRD);
        });

        await test.step("US03.2 c9 i c12 · Si el compromiso se retira mientras el diálogo está abierto, la confirmación avisa y el importe no vuelve dos veces", async () => {
          await openMyInvestments(page);
          await retireButton(cards().first()).click();
          await expect(retireDialog(page)).toBeVisible();

          // La mateixa aportació es retira fora d'aquest diàleg (p. ex. des d'una altra pestanya).
          const elsewhere = await page.request.post(
            `/api/opportunities/${opportunityId}/commitments/${thirdId}/retire`,
          );
          expect(elsewhere.status()).toBe(200);
          const capital = await committedCapital(page, opportunityId);

          await retireDialog(page).getByRole("button", { name: "Confirmar retirada" }).click();

          await expect(retireDialog(page).getByRole("alert")).toHaveText("Este compromiso ya no se puede retirar.");
          await expect(retireDialog(page).getByRole("button", { name: "Confirmar retirada" })).toBeDisabled();
          expect(await committedCapital(page, opportunityId)).toBe(capital);
          await retireDialog(page).getByRole("button", { name: "Cancelar" }).click();

          await expect(page.getByRole("heading", { name: "Aún no has realizado ninguna inversión" })).toBeVisible();
          await openMyBalance(page);
          // Els 1.000,00 € només han tornat una vegada.
          await expectWalletBalance(page, BALANCE, 0);
        });
      },
    );

    test("las aportaciones con el plazo finalizado o la financiación completada no se pueden retirar", async ({ page }) => {
      await test.step("1. Iniciar sesión con la inversora de solo lectura y abrir «Mis inversiones»", async () => {
        await loginThroughUi(page, SEEDED_INVESTOR);
        await openMyInvestments(page);
      });

      await test.step("US03.2 c6 · La aportación a una oportunidad con el plazo finalizado no muestra «Retirar compromiso»", async () => {
        const card = page.getByRole("article", { name: PORTFOLIO.expired, exact: true });
        await expect(card.getByText("Plazo finalizado", { exact: true })).toBeVisible();
        await expect(retireButton(card)).toHaveCount(0);
      });

      await test.step("US03.2 c7 · La aportación a una oportunidad que alcanzó el objetivo no muestra el botón y la campaña sigue cerrada", async () => {
        const card = page.getByRole("article", { name: PORTFOLIO.funded, exact: true });
        await expect(card.getByText("Financiación completada", { exact: true })).toBeVisible();
        await expect(retireButton(card)).toHaveCount(0);
      });

      await test.step("Las aportaciones en financiación de la misma cuenta sí muestran el botón", async () => {
        const inFunding = page.getByRole("article", { name: PORTFOLIO.realEstateInFunding, exact: true });
        await expect(inFunding).toHaveCount(2);
        for (const card of await inFunding.all()) await expect(retireButton(card)).toBeVisible();
      });
    });

    test("la aportación inicial de la entidad promotora no se puede retirar", async ({ page }) => {
      await test.step("1. Iniciar sesión con la entidad promotora de los flujos y abrir «Mis inversiones»", async () => {
        await loginThroughUi(page, SEEDED_FLOWS_PROMOTER);
        await openMyInvestments(page);
      });

      await test.step("US03.2 c8 · La aportación inicial a su oportunidad en financiación no muestra «Retirar compromiso»", async () => {
        const card = page.getByRole("article", { name: TITLE, exact: true });
        await expect(card.getByText("En financiación", { exact: true })).toBeVisible();
        await expect(factValue(card, "Tu inversión")).toHaveText(eur(100_000));
        await expect(retireButton(card)).toHaveCount(0);
      });
    });

    test("sin sesión, «Mis inversiones» lleva al inicio de sesión", async ({ page }) => {
      await test.step("US03.2 c11 · Sin sesión, «Mis inversiones» lleva al inicio de sesión", async () => {
        await page.goto("/my-investments");
        await expect(page).toHaveURL(/\/login$/);
        await expect(retireButton(page.getByRole("main"))).toHaveCount(0);
      });
    });
  });
};
