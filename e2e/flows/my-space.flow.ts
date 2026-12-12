import { expect, test } from "@playwright/test";
import { createAccount, loginThroughUi, logoutThroughUi, mainNav, uniqueSuffix } from "../support/accounts";
import { mySpaceNav, openMySpace } from "../support/my-space";

const sections = [
  ["Mis datos", "/my-data"],
  ["Mi saldo", "/my-balance"],
  ["Mis inversiones", "/my-investments"],
  ["Oportunidades guardadas", "/saved-opportunities"],
  ["Notificaciones", "/notifications"],
] as const;

export function registerMySpaceFlow() {
  test.describe("US01.10 · Mi espacio", () => {
    test("un compte consulta les seves dades i navega entre les seccions personals", async ({ page }) => {
      const account = await createAccount(page, "espacio", { firstName: "Elena", lastName: "Vidal" });
      await loginThroughUi(page, account);
      const nav = mySpaceNav(page);

      await test.step("US01.10 c1 · La capçalera obre «Mi espacio» a «Mis datos»", async () => {
        await openMySpace(page);
        await expect(page).toHaveURL("/my-data");
        await expect(page.getByRole("heading", { name: "Mi espacio", exact: true })).toBeVisible();
        await expect(page.getByText("Consulta y gestiona tu información y actividad en la plataforma.")).toBeVisible();
        await expect(nav.getByRole("link", { name: "Mis datos" })).toHaveAttribute("aria-current", "page");
      });

      await test.step("US01.10 c3 · Les dades personals corresponen al compte en ús", async () => {
        const personal = page.getByRole("region", { name: "Datos personales" });
        await expect(personal.getByRole("term")).toHaveText(["Nombre", "Apellidos", "Correo electrónico", "Teléfono"]);
        await expect(personal.getByRole("definition")).toHaveText(["Elena", "Vidal", account.email, "+34 612 345 678"]);
      });

      await test.step("US01.10 c5 · El compte sense entitat només veu les seccions comunes", async () => {
        await expect(nav.getByRole("link")).toHaveText(sections.map(([name]) => name));
        await expect(page.getByRole("heading", { name: "Entidad promotora" })).toHaveCount(0);
      });

      await test.step("US01.10 c2 · La barra conserva l’ordre i marca la secció activa", async () => {
        for (const [name, path] of sections) {
          const tab = nav.getByRole("link", { name, exact: true });
          await tab.click();
          await expect(page).toHaveURL(path);
          await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
          await expect(tab).toHaveAttribute("aria-current", "page");
        }
      });
    });

    test("L’entitat promotora té la seva secció i l’última pestanya", async ({ page }) => {
      await test.step("US01.10 c4 · L’entitat promotora té la seva secció i l’última pestanya", async () => {
        for (const complete of [true, false]) {
          const legalName = `Promotora ${uniqueSuffix()} SL`;
          const account = await createAccount(page, "espacio.entidad", {
            promotingEntity: { legal_name: legalName, ...(complete ? { founding_year: 2012, location: "Girona" } : {}) },
          });
          await loginThroughUi(page, account);
          await openMySpace(page);
          const entity = page.getByRole("region", { name: "Entidad promotora" });
          await expect(entity.getByRole("definition")).toHaveText(complete ? [legalName, "2012", "Girona"] : [legalName]);
          await expect(entity.getByRole("term")).toHaveText(complete ? ["Razón social", "Año de fundación", "Ubicación"] : ["Razón social"]);
          const links = mySpaceNav(page).getByRole("link");
          await expect(links).toHaveText([...sections.map(([name]) => name), "Mis oportunidades"]);
          await links.last().click();
          await expect(page).toHaveURL("/my-opportunities");
          await logoutThroughUi(page);
        }
      });
    });

    test("Un visitant no pot entrar a les seccions personals", async ({ page }) => {
      await test.step("US01.10 c6 · Un visitant no pot entrar a les seccions personals", async () => {
        await page.goto("/");
        await expect(mainNav(page).getByRole("link", { name: "Registrarse" })).toBeVisible();
        await expect(mainNav(page).getByRole("link", { name: "Mi espacio" })).toHaveCount(0);
        for (const path of [...sections.map(([, route]) => route), "/my-opportunities"]) {
          await page.goto(path);
          await expect(page).toHaveURL("/login");
          await expect(page.getByRole("button", { name: "Iniciar sesión" })).toBeVisible();
        }
      });
    });
  });
}
