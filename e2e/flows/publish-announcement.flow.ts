import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { createAccount, loginThroughUi, logoutThroughUi, uniqueSuffix } from "../support/accounts";
import { openMySpaceSection } from "../support/my-space";
import { ANNOUNCEMENTS_OPPORTUNITY, PORTFOLIO, SEEDED_FLOWS_PROMOTER, SEEDED_PROMOTER } from "../support/seed";

const REQUIRED = "Este campo es obligatorio.";

const card = (page: Page, title: string) => page.getByRole("article", { name: title, exact: true });
const publishAction = (page: Page, title: string) =>
  card(page, title).getByRole("button", { name: `Publicar novedad en ${title}` });
const dialog = (page: Page) => page.getByRole("dialog");
const titleField = (page: Page) => dialog(page).getByRole("textbox", { name: /Título/ });
const messageField = (page: Page) => dialog(page).getByRole("textbox", { name: /Mensaje/ });
const submit = (page: Page) => dialog(page).getByRole("button", { name: "Publicar novedad", exact: true });

// US06.3. Només publica amb `promotora.flujos.e2e` i a ANNOUNCEMENTS_OPPORTUNITY, l'única excepció
// a la regla de només lectura del seed. La cartera de `promotora.e2e` només es consulta.
// Cada intent registra els seus destinataris i només cerca el seu títol únic a Notificaciones.
export const registerPublishAnnouncementFlow = () => {
  test.describe("Flujo de Publicar novedad (US06.3)", () => {
    test("la entidad promotora publica una novedad y solo sus inversores la reciben una vez", async ({ page, browser, baseURL }) => {
      test.setTimeout(90_000);
      // Títol únic per intent: un reintent de la CI no es confon amb una novetat anterior.
      const title = `Avance de las obras ${uniqueSuffix()}`;
      const message = "Las obras de rehabilitación han comenzado. Os informaremos de los próximos avances.";
      let opportunityId = 0;
      let before: Record<string, unknown> = {};
      const conditions = (data: Record<string, unknown>) => Object.fromEntries(
        ["id", "type", "title", "description", "location", "target_amount_cents", "minimum_contribution_cents", "deadline", "status"].map((key) => [key, data[key]]),
      );
      const recipients: { page: Page; context: BrowserContext; contributions: number }[] = [];
      try {

        await test.step("US06.3 c8 · Sin sesión, «Mis oportunidades» lleva al inicio de sesión y no ofrece publicar", async () => {
          await page.goto("/my-opportunities");
          await expect(page).toHaveURL(/\/login$/);
        });

        await test.step("US06.3 c1 · «Publicar novedad» solo aparece en las oportunidades que admiten novedades", async () => {
          await loginThroughUi(page, SEEDED_PROMOTER);
          await openMySpaceSection(page, "Mis oportunidades");

          await expect(publishAction(page, PORTFOLIO.realEstateInFunding)).toBeVisible();
          await expect(card(page, PORTFOLIO.pendingReview).getByRole("button", { name: /Publicar novedad/ })).toHaveCount(0);
          await expect(card(page, PORTFOLIO.closed).getByRole("button", { name: /Publicar novedad/ })).toHaveCount(0);
          // L'acció s'afegeix a la tarjeta sense treure'n les dades.
          await expect(card(page, PORTFOLIO.realEstateInFunding).getByText("Inversores")).toBeVisible();
          await expect(card(page, PORTFOLIO.realEstateInFunding).getByText("Fecha límite")).toBeVisible();

          await logoutThroughUi(page);
        });

        await test.step("US06.3 c2 · El formulario muestra la oportunidad, «Título», «Mensaje», «Cancelar» y «Publicar novedad»", async () => {
          const catalog = await page.request.get("/api/opportunities", { params: { name: ANNOUNCEMENTS_OPPORTUNITY } });
          expect(catalog.status()).toBe(200);
          const opportunity = (await catalog.json()).find((item: { title: string }) => item.title === ANNOUNCEMENTS_OPPORTUNITY);
          expect(opportunity).toBeDefined();
          opportunityId = opportunity.id;
          for (const contributions of [2, 1, 0]) {
            const context = await browser.newContext({ baseURL });
            const recipient = await context.newPage();
            recipients.push({ context, page: recipient, contributions });
            const account = await createAccount(recipient, "publicacio.destinatari", { balanceCents: contributions * 10_000 });
            await loginThroughUi(recipient, account);
            for (let i = 0; i < contributions; i++) {
              const response = await recipient.request.post(`/api/opportunities/${opportunityId}/commitments`, { data: { amount_cents: 10_000 } });
              expect(response.status(), await response.text()).toBe(201);
            }
          }
          await loginThroughUi(page, SEEDED_FLOWS_PROMOTER);
          await openMySpaceSection(page, "Mis oportunidades");
          const initial = await page.request.get(`/api/opportunities/${opportunityId}`);
          expect(initial.status()).toBe(200);
          before = conditions(await initial.json());
          await publishAction(page, ANNOUNCEMENTS_OPPORTUNITY).click();

          await expect(dialog(page).getByRole("heading", { name: "Publicar novedad" })).toBeVisible();
          await expect(dialog(page).getByRole("textbox", { name: "Oportunidad" })).toHaveValue(ANNOUNCEMENTS_OPPORTUNITY);
          await expect(titleField(page)).toBeVisible();
          await expect(messageField(page)).toBeVisible();
          await expect(dialog(page).getByRole("button", { name: "Cancelar" })).toBeVisible();
          await expect(submit(page)).toBeVisible();
        });

        await test.step("US06.3 c6 · Sin título ni mensaje, o solo con espacios, no se publica", async () => {
          await submit(page).click();
          await expect(dialog(page).getByText(REQUIRED)).toHaveCount(2);

          await titleField(page).fill("   ");
          await messageField(page).fill("   ");
          await submit(page).click();
          await expect(dialog(page).getByText(REQUIRED)).toHaveCount(2);
          await expect(dialog(page)).toBeVisible();
        });

        await test.step("US06.3 c7 · «Cancelar» vuelve a «Mis oportunidades» sin publicar", async () => {
          await titleField(page).fill(title);
          await messageField(page).fill(message);
          await dialog(page).getByRole("button", { name: "Cancelar" }).click();

          await expect(dialog(page)).toHaveCount(0);
          await expect(page).toHaveURL(/\/my-opportunities$/);
          await expect(page.getByText("Novedad publicada correctamente.")).toHaveCount(0);
          for (const recipient of recipients.filter((item) => item.contributions > 0)) {
            await openMySpaceSection(recipient.page, "Notificaciones");
            await expect(recipient.page.getByRole("link").filter({ hasText: title })).toHaveCount(0);
          }
        });

        await test.step("US06.3 c3 · Al publicar, vuelve a «Mis oportunidades» con «Novedad publicada correctamente.»", async () => {
          await publishAction(page, ANNOUNCEMENTS_OPPORTUNITY).click();
          // Cancel·lar no ha desat res: el formulari torna a ser buit.
          await expect(titleField(page)).toHaveValue("");
          await titleField(page).fill(title);
          await messageField(page).fill(message);
          await submit(page).click();

          await expect(page.getByRole("status").filter({ hasText: "Novedad publicada correctamente." })).toBeVisible();
          await expect(dialog(page)).toHaveCount(0);
          await expect(page).toHaveURL(/\/my-opportunities$/);
        });

        await test.step("US06.3 c10 · Publicar no cambia la oportunidad", async () => {
          await page.reload();
          await expect(card(page, ANNOUNCEMENTS_OPPORTUNITY)).toBeVisible();
          const current = await page.request.get(`/api/opportunities/${opportunityId}`);
          expect(current.status()).toBe(200);
          expect(conditions(await current.json())).toEqual(before);
        });

        await test.step("US06.3 c3–c5 · Recepció única, lectura persistent i privacitat", async () => {
          let detailUrl = "";
          for (const recipient of recipients.filter((item) => item.contributions > 0)) {
            await openMySpaceSection(recipient.page, "Notificaciones");
            const list = recipient.page.getByRole("list", { name: "Notificaciones", exact: true });
            const notice = list.getByRole("link").filter({ hasText: title });
            await expect(notice).toHaveCount(1);
            await expect(notice).toContainText(ANNOUNCEMENTS_OPPORTUNITY);
            await expect(notice).toContainText("Sin leer.");
            expect(await notice.getByText(title, { exact: true }).evaluate((element) => Number(getComputedStyle(element).fontWeight))).toBeGreaterThanOrEqual(600);
            await notice.click();
            detailUrl = recipient.page.url();
            await expect(recipient.page.getByRole("article", { name: title })).toContainText(message);
            await recipient.page.getByRole("link", { name: "Volver a notificaciones" }).click();
            await recipient.page.reload();
            const read = recipient.page.getByRole("list", { name: "Notificaciones", exact: true }).getByRole("link").filter({ hasText: title });
            await expect(read).toHaveCount(1);
            await expect(read).not.toContainText("Sin leer.");
          }
          const outsider = recipients.find((item) => item.contributions === 0)!.page;
          await openMySpaceSection(outsider, "Notificaciones");
          await expect(outsider.getByRole("link").filter({ hasText: title })).toHaveCount(0);
          await outsider.goto(detailUrl);
          await expect(outsider.getByRole("alert")).toContainText("Esta notificación no existe o no está disponible.");
          await expect(outsider.getByRole("article", { name: title })).toHaveCount(0);
        });

        await test.step("US06.3 c8 · Si la sesión se pierde con el formulario abierto, publicar lleva al inicio de sesión", async () => {
          await publishAction(page, ANNOUNCEMENTS_OPPORTUNITY).click();
          await titleField(page).fill(`${title} sin sesión`);
          await messageField(page).fill(message);
          // Sense la galeta, el backend respon 401 i no desa cap novetat.
          await page.context().clearCookies({ name: "session" });
          await submit(page).click();

          await expect(page).toHaveURL(/\/login$/);
          await expect(dialog(page)).toHaveCount(0);
          await expect(page.getByText("No se ha podido publicar la novedad. Inténtalo de nuevo.")).toHaveCount(0);
        });
      } finally { await Promise.all(recipients.map(({ context }) => context.close())); }
    });
  });
};
