import { randomUUID } from "node:crypto";
import { expect, test, type Page, type Request } from "@playwright/test";
import { loginThroughUi, logoutThroughUi } from "../support/accounts";
import { eur } from "../support/money";
import { openMySpaceSection } from "../support/my-space";
import { expectWalletBalance, openMyBalance } from "../support/pages";
import { factValue, summary } from "../support/portfolio";
import {
  DISTRIBUTION_INVESTOR_WALLET as INVESTOR_WALLET,
  DISTRIBUTION_PROMOTER_WALLET as PROMOTER_WALLET,
  DISTRIBUTION_SETS,
  PORTFOLIO,
} from "../support/seed";

// Entitat 20 % i inversora 80 %: amb 333,33 € sobra un cèntim, que va a l'entitat perquè la seva
// part decimal és més gran (66,666 davant de 266,664). La suma torna a ser exactament l'import.
const AMOUNT = 33_333;
const PROMOTER_SHARE = 6_667;
const INVESTOR_SHARE = 26_666;
const AFTER_DISTRIBUTION = PROMOTER_WALLET.available - AMOUNT + PROMOTER_SHARE;
// c8: el resum s'obre amb 700,00 € i, abans de confirmar, una retirada de 100,00 € el deixa curt.
const LATE_WITHDRAWAL = 10_000;
const AFTER_WITHDRAWAL = AFTER_DISTRIBUTION - LATE_WITHDRAWAL;
const IBAN = "ES91 2100 0418 4502 0005 1332";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DISTRIBUTIONS_ROUTE = "**/api/opportunities/*/distributions";

type DistributionSet = (typeof DISTRIBUTION_SETS)[number];

const card = (page: Page, title: string) => page.getByRole("article", { name: title, exact: true });
const distributeButton = (page: Page, title: string) =>
  card(page, title).getByRole("button", { name: "Repartir fondos" });
const history = (page: Page, title: string) =>
  card(page, title).getByRole("region", { name: "Repartos", exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
const amountField = (page: Page) => dialog(page).getByRole("textbox", { name: "Importe a repartir" });
const heading = (page: Page, name: string) => dialog(page).getByRole("heading", { name, exact: true });
const button = (page: Page, name: string) => dialog(page).getByRole("button", { name, exact: true });

const isDistribution = (request: Request) =>
  request.method() === "POST" && /^\/api\/opportunities\/\d+\/distributions$/.test(new URL(request.url()).pathname);

// El primer conjunt que cap intent ha fet servir: el de l'entitat que encara té el saldo inicial.
async function loginWithUnusedSet(page: Page): Promise<DistributionSet> {
  for (const set of DISTRIBUTION_SETS) {
    await loginThroughUi(page, set.promoter);
    const response = await page.request.get("/api/me/wallet");
    expect(response.status()).toBe(200);
    const wallet = await response.json();
    if (wallet.available_cents === PROMOTER_WALLET.available && wallet.committed_cents === PROMOTER_WALLET.committed) {
      return set;
    }
    await logoutThroughUi(page);
  }
  throw new Error("No queda ningún conjunto de reparto sin usar: el seed crea tres, uno por intento.");
}

async function openDistribution(page: Page, set: DistributionSet, availableCents: number) {
  await distributeButton(page, set.completed).click();
  await expect(heading(page, "Repartir fondos")).toBeVisible();
  // El saldo es llegeix en obrir: «Continuar» espera que hagi arribat.
  await expect(dialog(page).getByRole("definition")).toHaveText([eur(availableCents), "2"]);
}

async function withdrawFromBalance(page: Page, amount: string, holder: string) {
  await page.getByRole("textbox", { name: /Importe a retirar/ }).fill(amount);
  await page.getByRole("textbox", { name: /IBAN de destino/ }).fill(IBAN);
  await page.getByRole("textbox", { name: /Titular de la cuenta/ }).fill(holder);
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Confirmar retirada" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Retirada realizada" })).toBeVisible();
}

// US08.1, i el c3 i el c4 de la US08.2 (l'historial abans i després de repartir). Escriu només amb el seu conjunt del seed (`DISTRIBUTION_SETS`), un per intent.
export const registerDistributeFundsFlow = () => {
  test.describe("Flujo de Repartir fondos (US08.1)", () => {
    test("la entidad promotora reparte 333,33 € entre sus dos inversores: cada uno recibe su parte una sola vez y solo la inversora recibe el aviso", async ({
      page,
      browser,
      baseURL,
    }) => {
      test.setTimeout(120_000);
      const posts: Request[] = [];
      page.on("request", (request) => {
        if (isDistribution(request)) posts.push(request);
      });
      const set = await loginWithUnusedSet(page);
      const own = await page.request.get("/api/me/opportunities");
      expect(own.status()).toBe(200);
      const ids = Object.fromEntries(
        ((await own.json()).opportunities as { id: number; title: string }[]).map((item) => [item.title, item.id]),
      );

      await test.step("US08.1 c1 · «Repartir fondos» solo aparece en la oportunidad propia con la adquisición completada", async () => {
        await openMySpaceSection(page, "Mis oportunidades");
        await expect(card(page, set.completed).getByText("Adquisición completada").first()).toBeVisible();
        await expect(distributeButton(page, set.completed)).toBeVisible();
        await expect(card(page, set.pendingAcquisition).getByText("Financiación completada")).toBeVisible();
        await expect(card(page, set.pendingAcquisition).getByRole("button", { name: "Repartir fondos" })).toHaveCount(0);
      });

      // També és el punt de partida del c4: la fila que hi apareixerà és la d'aquest repartiment.
      await test.step("US08.2 c3 · Antes de repartir, la completada aún no tiene repartos y la pendiente de adquisición no muestra ninguno", async () => {
        await expect(history(page, set.completed)).toContainText("Aún no has hecho ningún reparto.");
        await expect(history(page, set.pendingAcquisition)).toHaveCount(0);
      });

      await test.step("US08.1 c2 · El formulario muestra la oportunidad, el importe, el saldo y los inversores; se vuelve sin repartir", async () => {
        await openDistribution(page, set, PROMOTER_WALLET.available);
        await expect(dialog(page).getByText(set.completed, { exact: true })).toBeVisible();
        await expect(dialog(page).getByRole("term")).toHaveText(["Saldo disponible", "Inversores que lo recibirán"]);
        await expect(amountField(page)).toBeFocused();
        await button(page, "Cancelar").click();
        await expect(dialog(page)).toHaveCount(0);

        // També amb el teclat, i amb un import ja escrit.
        await openDistribution(page, set, PROMOTER_WALLET.available);
        await amountField(page).fill("50");
        await page.keyboard.press("Escape");
        await expect(dialog(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/my-opportunities$/);
        await expect(distributeButton(page, set.completed)).toBeVisible();
        expect(posts).toHaveLength(0);
      });

      await test.step("US08.1 c3 · Un importe vacío, de 0 o con tres decimales, o superior al saldo, muestra su error en el campo", async () => {
        await openDistribution(page, set, PROMOTER_WALLET.available);
        for (const value of ["", "0", "10,555"]) {
          await amountField(page).fill(value);
          await button(page, "Continuar").click();
          await expect(dialog(page).getByText("Introduce un importe válido.")).toBeVisible();
        }
        await amountField(page).fill("1000,01");
        await button(page, "Continuar").click();
        await expect(dialog(page).getByText("No tienes saldo disponible suficiente.")).toBeVisible();
        await expect(dialog(page).getByRole("link", { name: /Ingresar fondos en «Mi saldo»/ })).toHaveAttribute(
          "href",
          "/my-balance/deposit",
        );
        await expect(heading(page, "Confirma el reparto")).toHaveCount(0);
        expect(posts).toHaveLength(0);
      });

      await test.step("US08.1 c4 · Con el teclado: el resumen muestra oportunidad, importe e inversores, y «Volver» conserva el importe", async () => {
        // Enter al camp: el navegador ho converteix en un clic a «Continuar» que react-aria tracta
        // com a virtual. El focus ha d'arribar a «Volver», no a la creu del diàleg.
        await amountField(page).fill("333,33");
        await amountField(page).press("Enter");
        await expect(heading(page, "Confirma el reparto")).toBeVisible();
        await expect(button(page, "Volver")).toBeFocused();
        await expect(dialog(page).getByRole("term")).toHaveText(["Oportunidad", "Importe a repartir", "Inversores"]);
        await expect(dialog(page).getByRole("definition")).toHaveText([set.completed, eur(AMOUNT), "2"]);
        await expect(button(page, "Confirmar reparto")).toBeEnabled();

        await page.keyboard.press("Enter");
        await expect(heading(page, "Repartir fondos")).toBeVisible();
        await expect(amountField(page)).toBeFocused();
        await expect(amountField(page)).toHaveValue("333,33");
        await expect(dialog(page).getByRole("definition")).toHaveText([eur(PROMOTER_WALLET.available), "2"]);
        expect(posts).toHaveLength(0);
      });

      await test.step("US08.1 c5 · Se pierde la respuesta: el reintento con la misma clave muestra el reparto y el saldo baja una sola vez", async () => {
        await amountField(page).press("Enter");
        await expect(button(page, "Volver")).toBeFocused();
        // El backend rep la primera petició i reparteix, però la resposta no arriba al navegador.
        let dropped = false;
        await page.route(DISTRIBUTIONS_ROUTE, async (route) => {
          if (dropped) return route.continue();
          dropped = true;
          await route.fetch();
          await route.abort("connectionreset");
        });
        // Un doble clic no envia un segon repartiment.
        await button(page, "Confirmar reparto").dblclick();
        await expect(button(page, "Repartiendo…")).toBeDisabled();

        await expect(heading(page, "Reparto realizado correctamente.")).toBeVisible();
        await expect(dialog(page).getByRole("status")).toHaveText(
          `Has repartido ${eur(AMOUNT)} entre 2 inversores. Tu saldo disponible ahora es de ${eur(AFTER_DISTRIBUTION)}, incluidos los ${eur(PROMOTER_SHARE)} que te corresponden como inversor.`,
        );
        await expect(button(page, "Cerrar")).toBeFocused();
        await page.unroute(DISTRIBUTIONS_ROUTE);

        // La petició perduda i el reintent automàtic: el mateix import i la mateixa clau.
        expect(posts).toHaveLength(2);
        const [first, retry] = posts.map((request) => request.postDataJSON());
        expect(first).toEqual({ amount_cents: AMOUNT, idempotency_key: expect.stringMatching(UUID_V4) });
        expect(retry).toEqual(first);

        await button(page, "Cerrar").click();
        await expect(dialog(page)).toHaveCount(0);
      });

      await test.step("US08.2 c4 · El reparto nuevo aparece en el historial y en el total sin recargar, una sola vez", async () => {
        const expectHistory = async () => {
          await expect(history(page, set.completed).getByRole("cell")).toHaveText([/\d{4}, \d{2}:\d{2}$/, eur(AMOUNT)]);
          await expect(history(page, set.completed).getByText("Total repartido")).toContainText(eur(AMOUNT));
        };
        await expectHistory();
        await page.reload();
        await expectHistory();
      });

      await test.step("US08.1 c5 · El saldo de la entidad baja una sola vez", async () => {
        await openMyBalance(page);
        await expect(page).toHaveURL(/\/my-balance$/);
        await expectWalletBalance(page, AFTER_DISTRIBUTION, PROMOTER_WALLET.committed);
        await page.reload();
        await expectWalletBalance(page, AFTER_DISTRIBUTION, PROMOTER_WALLET.committed);
      });

      await test.step("US08.1 c8 · El saldo deja de ser suficiente antes de confirmar: no se reparte y el campo lo indica", async () => {
        await openMySpaceSection(page, "Mis oportunidades");
        await openDistribution(page, set, AFTER_DISTRIBUTION);
        await amountField(page).fill("700");
        await button(page, "Continuar").click();
        await expect(heading(page, "Confirma el reparto")).toBeVisible();

        // Mentre el resum és obert, una altra pestanya retira 100,00 €.
        const otherTab = await page.context().newPage();
        await otherTab.goto("/my-balance/withdraw");
        await withdrawFromBalance(otherTab, "100", "Rita Repartiments");
        await otherTab.close();

        await button(page, "Confirmar reparto").click();
        await expect(dialog(page).getByRole("alert")).toHaveText("No tienes saldo disponible suficiente.");
        await expect(
          dialog(page).getByText("No se ha hecho el reparto y no ha cambiado ningún saldo.", { exact: false }),
        ).toBeVisible();
        await expect(button(page, "Ir a Mi saldo")).toBeVisible();
        await expect(button(page, "Volver")).toBeFocused();

        await button(page, "Volver").click();
        await expect(amountField(page)).toHaveValue("700,00");
        await expect(dialog(page).getByText("No tienes saldo disponible suficiente.")).toBeVisible();
        await expect(dialog(page).getByRole("definition")).toHaveText([eur(AFTER_WITHDRAWAL), "2"]);
        await button(page, "Cancelar").click();
        expect(posts).toHaveLength(3);

        await openMyBalance(page);
        await expectWalletBalance(page, AFTER_WITHDRAWAL, PROMOTER_WALLET.committed);
      });

      await test.step("US08.1 c7 · No se puede repartir en una oportunidad propia sin la adquisición completada ni en la de otra entidad", async () => {
        const body = () => ({ data: { amount_cents: 1_000, idempotency_key: randomUUID() } });
        const notCompleted = await page.request.post(
          `/api/opportunities/${ids[set.pendingAcquisition]}/distributions`,
          body(),
        );
        expect(notCompleted.status()).toBe(409);
        expect((await notCompleted.json()).code).toBe("acquisition_not_completed");

        const catalog = await page.request.get("/api/opportunities", { params: { name: PORTFOLIO.realEstateInFunding } });
        expect(catalog.status()).toBe(200);
        const foreign = ((await catalog.json()) as { id: number; title: string }[]).find(
          (item) => item.title === PORTFOLIO.realEstateInFunding,
        );
        expect(foreign).toBeDefined();
        expect((await page.request.post(`/api/opportunities/${foreign!.id}/distributions`, body())).status()).toBe(404);

        await page.reload();
        await expectWalletBalance(page, AFTER_WITHDRAWAL, PROMOTER_WALLET.committed);
      });

      const investorContext = await browser.newContext({ baseURL });
      try {
        const investor = await investorContext.newPage();
        await loginThroughUi(investor, set.investor);

        await test.step("US08.1 c6 · La inversora recibe un aviso con la oportunidad y su parte, y lo abre", async () => {
          await openMySpaceSection(investor, "Notificaciones");
          const rows = investor
            .getByRole("list", { name: "Notificaciones", exact: true })
            .getByRole("link")
            .filter({ hasText: set.completed });
          await expect(rows).toHaveCount(1);
          await expect(rows).toContainText("Reparto recibido");
          await expect(rows).toContainText(`Has recibido ${eur(INVESTOR_SHARE)}.`);
          await expect(rows).toContainText("Sin leer.");

          await rows.click();
          const article = investor.getByRole("article", { name: "Reparto recibido" });
          await expect(article).toContainText(set.completed);
          await expect(article).toContainText(`Has recibido ${eur(INVESTOR_SHARE)}.`);
          await investor.getByRole("link", { name: "Volver a notificaciones" }).click();
          await expect(rows).not.toContainText("Sin leer.");
        });

        await test.step("US08.3 CA1–CA3 · El reparto nuevo aparece una sola vez en la inversión y el total recibido, separado de las reservas", async () => {
          await openMySpaceSection(investor, "Mis inversiones");
          const completed = card(investor, set.completed);
          await expect(completed).toHaveCount(1);
          await expect(factValue(completed, "Total recibido")).toHaveText(eur(INVESTOR_SHARE));
          await expect(factValue(completed, "Invertido")).toHaveText(eur(80_000));
          await expect(completed.getByRole("region", { name: "Repartos recibidos", exact: true }).getByRole("cell")).toHaveText([
            /\d{4}, \d{2}:\d{2}$/, eur(INVESTOR_SHARE),
          ]);
          await expect(summary(investor).getByRole("definition")).toHaveText([eur(80_000), eur(INVESTOR_SHARE), eur(80_000)]);
          await expect(card(investor, set.pendingAcquisition).getByRole("region", { name: "Repartos recibidos", exact: true })).toHaveCount(0);
          await investor.reload();
          await expect(factValue(completed, "Total recibido")).toHaveText(eur(INVESTOR_SHARE));
        });

        await test.step("US08.1 c5 · La inversora tiene su parte en el saldo disponible y la puede retirar", async () => {
          await openMyBalance(investor);
          await expectWalletBalance(investor, INVESTOR_WALLET.available + INVESTOR_SHARE, INVESTOR_WALLET.committed);
          await investor.getByRole("link", { name: "Retirar fondos" }).click();
          await investor.getByRole("button", { name: "Retirar todo" }).click();
          await expect(investor.getByRole("textbox", { name: /Importe a retirar/ })).toHaveValue("266,66");
          await withdrawFromBalance(investor, "266,66", "Roc Repartiments");
          await expectWalletBalance(investor, INVESTOR_WALLET.available, INVESTOR_WALLET.committed);
        });

        await test.step("US08.1 c7 · Una cuenta sin entidad promotora no puede repartir", async () => {
          const attempt = await investor.request.post(`/api/opportunities/${ids[set.completed]}/distributions`, {
            data: { amount_cents: 1_000, idempotency_key: randomUUID() },
          });
          expect(attempt.status()).toBe(403);
          await investor.reload();
          await expectWalletBalance(investor, INVESTOR_WALLET.available, INVESTOR_WALLET.committed);
        });
      } finally {
        await investorContext.close();
      }

      await test.step("US08.1 c6 · La entidad que reparte no recibe ningún aviso", async () => {
        await openMySpaceSection(page, "Notificaciones");
        await expect(page.getByText("Todavía no tienes notificaciones.")).toBeVisible();
      });
    });
  });
};
