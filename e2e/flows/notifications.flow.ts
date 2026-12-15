
import { expect, test } from "@playwright/test";
import { createAccount, E2E_PASSWORD, loginThroughUi, logoutThroughUi, uniqueSuffix } from "../support/accounts";
import { mySpaceNav, openMySpaceSection } from "../support/my-space";

export function registerNotificationsFlow() {
  test("US05.3 · consulta, lectura persistent i privacitat de les notificacions", async ({ page, browser, baseURL }) => {
    const account = await createAccount(page, "notificacions", { balanceCents: 10_000 });
    await loginThroughUi(page, account);
    await test.step("US05.3 c1, c6 · Pestanya, barra i estat buit", async () => {
      await openMySpaceSection(page, "Notificaciones");
      await expect(mySpaceNav(page).getByRole("link", { name: "Notificaciones" })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { name: "Notificaciones", exact: true })).toBeVisible();
      await expect(page.getByText("Consulta las novedades de las oportunidades en las que has invertido.")).toBeVisible();
      await expect(page.getByText("Todavía no tienes notificaciones.")).toBeVisible();
      await expect(page.getByText("Aquí aparecerán las novedades de las oportunidades en las que has invertido.")).toBeVisible();
    });

    // Dades pròpies sobre l’oportunitat reservada pel seed per a aquest flux.
    const catalog = await page.request.get("/api/opportunities");
    expect(catalog.status()).toBe(200);
    const opportunity = (await catalog.json()).find((item: { title: string }) => item.title === "Rehabilitación Carrer Major");
    expect(opportunity).toBeTruthy();
    const commitment = await page.request.post(`/api/opportunities/${opportunity.id}/commitments`, { data: { amount_cents: 10_000 } });
    expect(commitment.status(), await commitment.text()).toBe(201);
    const promoterContext = await browser.newContext({ baseURL });
    const messages = ["Primera novedad", "Segunda novedad"].map((label) => ({
      title: `${label} ${uniqueSuffix()}`, message: "Primera línea.\n\nSegunda línea con el avance del proyecto.",
    }));
    try {
      const promoter = await promoterContext.newPage();
      await loginThroughUi(promoter, { email: "promotora.flujos.e2e@fintech.com", password: E2E_PASSWORD });
      for (const data of messages) {
        const response = await promoter.request.post(`/api/opportunities/${opportunity.id}/announcements`, { data });
        expect(response.status(), await response.text()).toBe(201);
      }
    } finally {
      await promoterContext.close();
    }

    const list = page.getByRole("list", { name: "Notificaciones", exact: true });
    const newest = messages[1];
    let detailUrl = "";
    await test.step("US05.3 c3, c4, c7 · Ordre, oportunitat, data, vista prèvia i no llegides", async () => {
      await page.reload();
      // Una altra novetat pot arribar mentre es consulta la llista; només s'afirma l'ordre de les pròpies.
      const links = list.getByRole("link").filter({ hasText: new RegExp(messages.map((item) => item.title).join("|")) });
      await expect(links).toHaveCount(2);
      await expect(links.nth(0)).toContainText(newest.title);
      await expect(links.nth(1)).toContainText(messages[0].title);
      for (const link of [links.nth(0), links.nth(1)]) {
        await expect(link).toContainText(opportunity.title);
        await expect(link).toContainText("Sin leer.");
        await expect(link).toContainText("Primera línea. Segunda línea con el avance del proyecto.");
        await expect(link).toContainText(/\d{1,2} \p{L}{3,5}\.? \d{4}/u);
        expect(await link.getByText(/novedad/).evaluate((element) => Number(getComputedStyle(element).fontWeight))).toBeGreaterThanOrEqual(600);
      }
    });
    await test.step("US05.3 c8, c9, c10 · Obrir, tornar, recarregar i reobrir conserva la lectura", async () => {
      await list.getByRole("link").filter({ hasText: newest.title }).click();
      detailUrl = page.url();
      const article = page.getByRole("article", { name: newest.title });
      await expect(article).toContainText(newest.message);
      await expect(mySpaceNav(page)).toBeVisible();
      await expect(mySpaceNav(page).getByRole("link", { name: "Notificaciones" })).toHaveAttribute("aria-current", "page");
      await page.getByRole("link", { name: "Volver a notificaciones" }).click();
      await page.reload();
      const row = list.getByRole("link").filter({ hasText: newest.title });
      await expect(row).toBeVisible();
      await expect(row).not.toContainText("Sin leer.");
      await expect(list.getByRole("link").filter({ hasText: messages[0].title })).toContainText("Sin leer.");
      await row.click();
      await expect(page.getByRole("article", { name: newest.title })).toContainText(newest.message);
    });
    await test.step("US05.3 c5 · Una altra persona no pot llegir la notificació", async () => {
      await logoutThroughUi(page);
      const other = await createAccount(page, "notificacions.altre");
      await loginThroughUi(page, other);
      await page.goto(detailUrl);
      await expect(page.getByRole("alert")).toContainText("Esta notificación no existe o no está disponible.");
      await expect(page.getByRole("article")).toHaveCount(0);
    });
    await test.step("US05.3 · Sense sessió, llista i detall redirigeixen al login", async () => {
      await logoutThroughUi(page);
      for (const url of ["/notifications", detailUrl]) {
        await page.goto(url);
        await expect(page).toHaveURL(/\/login$/);
      }
    });
  });
}
