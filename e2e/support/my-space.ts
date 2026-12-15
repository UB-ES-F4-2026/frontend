import type { Page } from "@playwright/test";
import { mainNav } from "./accounts";

export const mySpaceNav = (page: Page) =>
  page.getByRole("navigation", { name: "Secciones de Mi espacio" });

export const openMySpace = (page: Page) =>
  mainNav(page).getByRole("link", { name: "Mi espacio", exact: true }).click();

export async function openMySpaceSection(page: Page, name: string) {
  await openMySpace(page);
  await mySpaceNav(page).getByRole("link", { name, exact: true }).click();
}
