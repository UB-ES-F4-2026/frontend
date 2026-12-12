import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it } from "vitest";
import HistoryLeaveGuard from "../src/components/HistoryLeaveGuard";

it("Atrás conserva els canvis fins que es confirma descartar-los", async () => {
  const router = createMemoryRouter([
    { path: "/list", element: <h1>Llista</h1> },
    { path: "/edit", element: <><HistoryLeaveGuard active /><h1>Edició</h1></> },
  ], { initialEntries: ["/list", "/edit"], initialIndex: 1 });
  render(<RouterProvider router={router} />);
  await act(async () => { await router.navigate(-1); });
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
  expect(router.state.location.pathname).toBe("/edit");
  await act(async () => { await router.navigate(-1); });
  await userEvent.click(screen.getByRole("button", { name: "Descartar cambios" }));
  expect(await screen.findByRole("heading", { name: "Llista" })).toBeInTheDocument();
});

it("recarregar només avisa mentre hi ha canvis sense desar", () => {
  const { rerender, unmount } = render(<HistoryLeaveGuard active />);
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event); expect(event.defaultPrevented).toBe(true);
  rerender(<HistoryLeaveGuard active={false} />);
  const clean = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(clean); expect(clean.defaultPrevented).toBe(false);
  unmount();
});
