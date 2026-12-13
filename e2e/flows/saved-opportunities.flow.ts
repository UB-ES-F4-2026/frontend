import { test, expect, type Page } from "@playwright/test";
import { createAccount, loginThroughUi, logoutThroughUi, mainNav } from "../support/accounts";
import { mySpaceNav, openMySpaceSection } from "../support/my-space";
import { catalogCard, catalogResponse, detailResponse, openOpportunityFromCatalog, searchCatalog } from "../support/pages";
import { PORTFOLIO, SEEDED_INVESTOR } from "../support/seed";

const bookmark = (page: Page, title: string) => page.getByRole("button", { name: "Guardar «" + title + "»", exact: true });
const empty = (page: Page) => page.getByRole("heading", { name: "Todavía no has guardado ninguna oportunidad" });
const openSaved = (page: Page) => openMySpaceSection(page, "Oportunidades guardadas");

async function toggle(page: Page, title: string, saved: boolean) {
  // Després d'un goto, el marcador pot aparèixer abans que s'hagi recuperat la sessió.
  await expect(mainNav(page).getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  const response = page.waitForResponse((res) =>
    /\/api\/opportunities\/\d+\/saved$/.test(res.url()) &&
    res.request().method() === (saved ? "PUT" : "DELETE"),
  );
  await bookmark(page, title).click();
  expect((await response).status()).toBe(204);
}

export const registerSavedOpportunitiesFlow = () => {
  test.describe("US02.4 · Oportunitats guardades", () => {
    for (const [title, type] of [
      [PORTFOLIO.realEstateInFunding, "real-estate"],
      [PORTFOLIO.equityInFunding, "equity"],
    ] as const) {
      test("guardar, retrobar i eliminar una oportunitat " + type, { tag: "@smoke" }, async ({ page }) => {
        const account = await createAccount(page, "saved");
        await loginThroughUi(page, account);

        await test.step("US02.4 c10 · Llista buida i accés al catàleg", async () => {
          await openSaved(page);
          await expect(empty(page)).toBeVisible();
          await page.getByRole("link", { name: "Explorar oportunidades" }).click();
          await expect(page).toHaveURL(/\/opportunities$/);
        });

        await test.step("US02.4 c1 · Guardar al catàleg sense obrir la fitxa ni duplicar la targeta", async () => {
          await searchCatalog(page, title);
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "false");
          await toggle(page, title, true);
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "true");
          await expect(page).toHaveURL(/\/opportunities$/);
          await openSaved(page);
          await expect(catalogCard(page, title)).toHaveCount(1);
          await expect(page.getByRole("heading", { level: 3 })).toHaveCount(1);
        });

        await test.step("US02.4 c4 · Secció seleccionada, títol, subtítol, marcador i fitxa corresponent", async () => {
          await expect(page.getByRole("heading", { level: 1, name: "Oportunidades guardadas" })).toBeVisible();
          await expect(page.getByText("Consulta las oportunidades que has guardado para revisarlas más adelante.")).toBeVisible();
          await expect(mySpaceNav(page).getByRole("link", { name: "Oportunidades guardadas" })).toHaveAttribute("aria-current", "page");
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "true");
          await detailResponse(page, () => catalogCard(page, title).click());
          await expect(page).toHaveURL(new RegExp("/opportunities/" + type + "/\\d+$"));
          await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "true");
        });

        await test.step("US02.4 c6 · Eliminar des de la fitxa sincronitza el catàleg i la llista", async () => {
          await toggle(page, title, false);
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "false");
          await catalogResponse(page, () => mainNav(page).getByRole("link", { name: "Oportunidades", exact: true }).click());
          await searchCatalog(page, title);
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "false");
          await openSaved(page);
          await expect(empty(page)).toBeVisible();
        });

        await test.step("US02.4 c2 · Guardar des de la fitxa sincronitza el catàleg", async () => {
          await openOpportunityFromCatalog(page, title);
          await toggle(page, title, true);
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "true");
          await catalogResponse(page, () => mainNav(page).getByRole("link", { name: "Oportunidades", exact: true }).click());
          await searchCatalog(page, title);
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "true");
        });

        await test.step("US02.4 c5 i c9 · Persisteix entre sessions i no apareix en un altre compte", async () => {
          await logoutThroughUi(page);
          const other = await createAccount(page, "saved-private");
          await loginThroughUi(page, other);
          await openSaved(page);
          await expect(empty(page)).toBeVisible();
          await logoutThroughUi(page);
          await loginThroughUi(page, account);
          await openSaved(page);
          await expect(catalogCard(page, title)).toHaveCount(1);
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "true");
        });

        await test.step("US02.4 c6 · Eliminar des del catàleg i des de la llista persisteix després de recarregar", async () => {
          await openOpportunityFromCatalog(page, title);
          await catalogResponse(page, () => mainNav(page).getByRole("link", { name: "Oportunidades", exact: true }).click());
          await searchCatalog(page, title);
          await toggle(page, title, false);
          await detailResponse(page, () => catalogCard(page, title).click());
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "false");
          await toggle(page, title, true);
          await openSaved(page);
          await toggle(page, title, false);
          await expect(empty(page)).toBeVisible();
          await page.reload();
          await expect(empty(page)).toBeVisible();
          await openOpportunityFromCatalog(page, title);
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "false");
        });
      });
    }

    test("cerca, filtres i oportunitats que ja no admeten aportacions", async ({ page }) => {
      // El compte sembrat només es consulta; mai no se'n modifica la llista.
      await loginThroughUi(page, SEEDED_INVESTOR);
      await openSaved(page);
      await test.step("US02.4 c8 · Cerca parcial, tipus combinat, cap coincidència i restabliment", async () => {
        await expect(page.getByLabel("Buscar por nombre")).toHaveAttribute("placeholder", "Buscar oportunidades...");
        await searchCatalog(page, "GIRONA");
        await expect(page.getByRole("heading", { level: 3 })).toHaveCount(2);
        await expect(catalogCard(page, PORTFOLIO.realEstateInFunding)).toBeVisible();
        await expect(catalogCard(page, PORTFOLIO.equityInFunding)).toBeVisible();
        await catalogResponse(page, async () => {
          await page.getByRole("button", { name: /Tipo de activo/ }).click();
          await page.getByRole("option", { name: "Empresarial", exact: true }).click();
        });
        await expect(page.getByRole("heading", { level: 3 })).toHaveText([PORTFOLIO.equityInFunding]);
        await searchCatalog(page, "cap-coincidencia-us024");
        await expect(page.getByText("No se encontraron oportunidades que coincidan con los criterios de búsqueda.")).toBeVisible();
        await expect(empty(page)).toHaveCount(0);
        await searchCatalog(page, "");
        await catalogResponse(page, async () => {
          await page.getByRole("button", { name: /Tipo de activo/ }).click();
          await page.getByRole("option", { name: "Todos", exact: true }).click();
        });
      });
      await test.step("US02.4 c7 · Les finançades, vençudes i tancades continuen visibles amb el seu estat", async () => {
        for (const [title, status] of [
          [PORTFOLIO.funded, "Financiación completada"],
          [PORTFOLIO.expired, "Plazo finalizado"],
          [PORTFOLIO.closed, "Oportunidad cerrada"],
        ]) {
          await searchCatalog(page, title);
          await expect(catalogCard(page, title)).toBeVisible();
          await expect(page.getByText(status, { exact: true })).toBeVisible();
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "true");
          await detailResponse(page, () => catalogCard(page, title).click());
          await expect(page.getByText(status, { exact: true })).toBeVisible();
          await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
          await expect(page.getByRole("button", { name: "Quiero invertir", exact: true })).toBeDisabled();
          await openSaved(page);
        }
      });
    });

    test("eliminar oportunitats no disponibles d’una llista pròpia", async ({ page }) => {
      // Preparació pròpia: no es reutilitza cap resultat del test de filtres.
      const unavailable: string[] = [];
      await loginThroughUi(page, SEEDED_INVESTOR);
      await openSaved(page);
      for (const title of [PORTFOLIO.funded, PORTFOLIO.expired]) {
        await searchCatalog(page, title);
        await detailResponse(page, () => catalogCard(page, title).click());
        unavailable.push(page.url());
        await openSaved(page);
      }
      await test.step("US02.4 c7 · Es poden eliminar de la llista pròpia tot i no admetre aportacions", async () => {
        await logoutThroughUi(page);
        await loginThroughUi(page, await createAccount(page, "saved-closed"));
        for (const [index, title] of [PORTFOLIO.funded, PORTFOLIO.expired].entries()) {
          await page.goto(unavailable[index]);
          await expect(bookmark(page, title)).toHaveAttribute("aria-pressed", "false");
          await toggle(page, title, true);
          await openSaved(page);
          await expect(catalogCard(page, title)).toBeVisible();
          await toggle(page, title, false);
          await expect(empty(page)).toBeVisible();
        }
      });
    });

    test("US02.4 c3 i c9 · Sense sessió no es guarda res ni es consulta la llista privada", async ({ page }) => {
      const mutations: string[] = [];
      page.on("request", (req) => {
        if (/\/api\/opportunities\/\d+\/saved$/.test(req.url()) && ["PUT", "DELETE"].includes(req.method())) mutations.push(req.url());
      });
      await page.goto("/saved-opportunities");
      await expect(page).toHaveURL(/\/login$/);
      await page.goto("/opportunities");
      await searchCatalog(page, PORTFOLIO.equityInFunding);
      await bookmark(page, PORTFOLIO.equityInFunding).click();
      await expect(page).toHaveURL(/\/login$/);
      await openOpportunityFromCatalog(page, PORTFOLIO.equityInFunding);
      await bookmark(page, PORTFOLIO.equityInFunding).click();
      await expect(page).toHaveURL(/\/login$/);
      await loginThroughUi(page, await createAccount(page, "saved-anon"));
      await openSaved(page);
      await expect(empty(page)).toBeVisible();
      expect(mutations).toEqual([]);
    });
  });
};
