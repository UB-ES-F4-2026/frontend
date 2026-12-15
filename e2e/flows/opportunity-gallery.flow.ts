import { test, expect } from "@playwright/test";
import { loginThroughUi } from "../support/accounts";
import { openOpportunityFromCatalog } from "../support/pages";
import { PORTFOLIO, SEEDED_INVESTOR } from "../support/seed";

// La galeria forma part de la capçalera del detall: c1 a US02.2.1 i c3 a US02.2.2.
const GALLERIES = [
  { title: PORTFOLIO.realEstateInFunding, story: "US02.2.1", criterion: "US02.2.1 c1" },
  { title: PORTFOLIO.equityInFunding, story: "US02.2.2", criterion: "US02.2.2 c3" },
] as const;

export const registerOpportunityGalleryFlow = () => {
  for (const { title, story, criterion } of GALLERIES) {
    test(story + " · Galería de imágenes de " + title, async ({ page }) => {
      await loginThroughUi(page, SEEDED_INVESTOR);
      let images: { url: string }[] = [];
      await test.step(criterion + " · Se muestran, en orden, todas las imágenes que devuelve el backend", async () => {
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
      await test.step(criterion + " · Vista ampliada, controles según el número de imágenes y cierre", async () => {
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
