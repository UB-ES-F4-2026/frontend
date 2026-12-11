import { test, expect } from "@playwright/test";
import { loginThroughUi } from "../support/accounts";
import { openOpportunityFromCatalog } from "../support/pages";
import { PORTFOLIO, SEEDED_INVESTOR } from "../support/seed";

export const registerOpportunityGalleryFlow = () => {
  for (const title of [PORTFOLIO.realEstateInFunding, PORTFOLIO.equityInFunding]) {
    test("BUG04 · galeria real de " + title, async ({ page }) => {
      await loginThroughUi(page, SEEDED_INVESTOR);
      let images: { url: string }[] = [];
      await test.step("BUG04 c1 · Es mostren totes les imatges retornades pel backend", async () => {
        const detail = await openOpportunityFromCatalog(page, title);
        const response = await page.request.get("/api/opportunities/" + detail.id);
        expect(response.ok()).toBeTruthy();
        images = (await response.json()).images;
        expect(images.length).toBeGreaterThan(0);
        for (const [index, image] of images.entries()) {
          if (images.length > 1) await page.getByRole("button", { name: "Mostrar imagen " + (index + 1) + " de " + images.length }).click();
          const photo = page.getByRole("img", { name: "Imagen " + (index + 1) + " de " + title, exact: true });
          await expect(photo).toHaveAttribute("src", image.url);
          await expect(photo).toBeVisible();
          await expect.poll(() => photo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
        }
      });
      await test.step("BUG04 c2–c3 · Ampliació, controls segons el nombre i tancament", async () => {
        await page.getByRole("button", { name: "Ampliar imagen " + images.length + " de " + images.length }).click();
        const dialog = page.getByRole("dialog", { name: "Imagen ampliada del inmueble" });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole("img")).toHaveAttribute("src", images[images.length - 1].url);
        if (images.length === 1) {
          await expect(dialog.getByRole("button", { name: "Imagen anterior" })).toHaveCount(0);
          await expect(dialog.getByRole("button", { name: "Imagen siguiente" })).toHaveCount(0);
        } else {
          await dialog.getByRole("button", { name: "Imagen anterior" }).click();
          await expect(dialog.getByRole("img")).toHaveAttribute("src", images[images.length - 2].url);
          await dialog.getByRole("button", { name: "Imagen siguiente" }).click();
          await expect(dialog.getByRole("img")).toHaveAttribute("src", images[images.length - 1].url);
        }
        await dialog.getByRole("button", { name: "Cerrar" }).click();
        await expect(dialog).toBeHidden();
        await expect(page.getByRole("button", { name: "Ampliar imagen " + images.length + " de " + images.length })).toBeFocused();
      });
    });
  }
};
