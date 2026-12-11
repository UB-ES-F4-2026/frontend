import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import Gallery from "../src/pages/opportunities/common/OpportunityGallery";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); });
});

it("BUG04 · una sola imatge no ofereix fletxes, tampoc ampliada", async () => {
  const user = userEvent.setup();
  render(<Gallery images={[{ src: "/one.png", alt: "Portada" }]} />);
  expect(screen.queryByRole("button", { name: /Imagen anterior|Imagen siguiente/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Ampliar imagen 1 de 1" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("img")).toHaveAttribute("src", "/one.png");
  expect(within(dialog).queryByRole("button", { name: /Imagen anterior|Imagen siguiente/ })).not.toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
  expect(screen.getByRole("button", { name: "Ampliar imagen 1 de 1" })).toHaveFocus();
});

it("BUG04 · les fletxes ampliades i el teclat naveguen i tornen a la imatge anterior", async () => {
  const user = userEvent.setup();
  render(<Gallery images={[{ src: "/one.png", alt: "Portada" }, { src: "/two.png", alt: "Interior" }]} />);
  await user.click(screen.getByRole("button", { name: "Ampliar imagen 1 de 2" }));
  const dialog = screen.getByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Imagen siguiente" }));
  expect(within(dialog).getByRole("img")).toHaveAttribute("src", "/two.png");
  await user.click(within(dialog).getByRole("button", { name: "Imagen anterior" }));
  expect(within(dialog).getByRole("img")).toHaveAttribute("src", "/one.png");
  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  expect(within(dialog).getByRole("img")).toHaveAttribute("src", "/two.png");
});
