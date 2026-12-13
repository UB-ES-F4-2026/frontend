import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyOpportunitiesPage from "../src/pages/my-opportunities/MyOpportunitiesPage";
import EditOpportunityPage from "../src/pages/my-opportunities/edit/EditOpportunityPage";
import { ApiError, fintechGet, fintechPatch } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import { useOpportunityEditStore } from "../src/store/useOpportunityEditStore";
import { useOpportunityStore } from "../src/store/useOpportunityStore";
import { useWalletStore } from "../src/store/useWalletStore";

// Editar una oportunitat (US06.2). Pàgines i stores reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPatch: vi.fn(),
}));

vi.mock("react-leaflet", async () => (await import("./support/reactLeaflet")).reactLeafletMock);

const get = vi.mocked(fintechGet);
const patch = vi.mocked(fintechPatch);

// L'oportunitat del mockup: pendent de revisió, amb l'aportació inicial de la mateixa entitat.
const REAL_ESTATE = {
  id: 31,
  type: "real_estate",
  status: "draft",
  funding_status: "pending_review",
  title: "Construcción de bloque de pisos en Vilassar de Mar",
  description: "Construcción de un bloque de viviendas en Vilassar de Mar.",
  location: { municipality: "Vilassar de Mar", province: "Barcelona", country: "España" },
  target_amount_cents: 100_000_000,
  committed_cents: 10_000_000,
  minimum_contribution_cents: 50_000,
  deadline: "2099-01-31T22:59:00Z",
  initial_contribution_cents: 10_000_000,
  real_estate: {
    purpose: "construction",
    intended_use: "sale",
    asset_type: "residential",
    surface_m2: "1250.50",
    planned_housing_units: 12,
    estimated_works_end: null,
    estimated_rental_start: null,
    public_latitude: null,
    public_longitude: null,
  },
  business: null,
  images: [
    { id: 5, content_type: "image/png", position: 0, url: "/api/opportunities/31/images/5" },
    { id: 6, content_type: "image/png", position: 1, url: "/api/opportunities/31/images/6" },
  ],
  date_published: null,
  can_manage: true,
};

const BUSINESS = {
  ...REAL_ESTATE,
  id: 40,
  type: "equity",
  title: "Cervecera artesana en Girona",
  initial_contribution_cents: null,
  committed_cents: 0,
  real_estate: null,
  business: { sector: "food_and_beverage", phase: "growth", pre_investment_valuation_cents: 135_000_000, equity_offered: "6.90" },
};

let editable: Record<string, unknown> | Error;

function CurrentPath() {
  return <p aria-label="Ruta actual">{useLocation().pathname}</p>;
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      {/* Fa el paper de la capçalera: un enllaç fora del formulari. */}
      <nav aria-label="Navegación">
        <Link to="/opportunities">Oportunidades</Link>
      </nav>
      <Routes>
        <Route path="/opportunities" element={<h1>Listado de oportunidades</h1>} />
        <Route path="/my-opportunities" element={<MyOpportunitiesPage />} />
        <Route path="/my-opportunities/:id/edit" element={<EditOpportunityPage />} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const user = () => userEvent.setup({ delay: null });
type User = ReturnType<typeof user>;

const path = () => screen.getByLabelText("Ruta actual");
const stepHeading = () => screen.getByRole("heading", { level: 2 });
const continueButton = () => screen.getByRole("button", { name: "Continuar" });
const titleField = () => screen.getByLabelText("Título");

const openForm = async (path = "/my-opportunities/31/edit") => {
  renderAt(path);
  return screen.findByRole("heading", { level: 1, name: /^Editar oportunidad/ });
};

// Continua fins a «Revisión» amb les dades que hi hagi.
const goToReview = async (u: User) => {
  await u.click(continueButton());
  await u.click(continueButton());
  await screen.findByText("8.000,00 €");
  await u.click(continueButton());
  expect(stepHeading()).toHaveTextContent("Revisión");
};

beforeEach(() => {
  vi.resetAllMocks();
  useOpportunityEditStore.setState(useOpportunityEditStore.getInitialState(), true);
  useOpportunityEditStore.getState().reset();
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useWalletStore.getState().reset();
  useAuthStore.setState({
    active_account: { id: 2, email: "promotora@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: true },
    sessionChecked: true,
  });
  editable = REAL_ESTATE;
  get.mockImplementation(async (url: string) => {
    if (url === "/me/opportunities/31" || url === "/me/opportunities/40") {
      if (editable instanceof Error) throw editable;
      return editable;
    }
    if (url === "/me/wallet") return { available_cents: 800_000, committed_cents: 10_000_000, currency: "eur" };
    if (url === "/me/opportunities") {
      return { summary: { committed_cents: 0, published_count: 0, in_funding_count: 0, pending_review_count: 1 }, opportunities: [] };
    }
    if (url === "/promotingentity") return [];
    throw new Error(`Petició inesperada: ${url}`);
  });
  patch.mockResolvedValue(REAL_ESTATE);
});

describe("obrir l'edició", () => {
  it("demana les dades actuals i obre el formulari immobiliari al primer pas", async () => {
    await openForm();

    expect(get).toHaveBeenCalledWith("/me/opportunities/31", expect.anything());
    expect(screen.getByRole("heading", { level: 1, name: "Editar oportunidad inmobiliaria" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Pasos" })).getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["1Información general", "2Inmueble", "3Financiación", "4Revisión"]);
    expect(stepHeading()).toHaveTextContent("Información general");
  });

  it("«Información general» mostra les dades i les imatges actuals", async () => {
    await openForm();

    expect(titleField()).toHaveValue("Construcción de bloque de pisos en Vilassar de Mar");
    expect(screen.getByLabelText("Descripción")).toHaveValue("Construcción de un bloque de viviendas en Vilassar de Mar.");
    expect(screen.getByLabelText("Municipio")).toHaveValue("Vilassar de Mar");
    expect(screen.getByLabelText("Provincia")).toHaveValue("Barcelona");
    expect(screen.getByLabelText("País")).toHaveValue("España");
    expect(screen.getByRole("img", { name: "Imagen 1" })).toHaveAttribute("src", "/api/opportunities/31/images/5");
    expect(screen.getByRole("img", { name: "Imagen 2" })).toHaveAttribute("src", "/api/opportunities/31/images/6");
    expect(screen.getByText("Portada").closest("div")).toContainElement(screen.getByRole("img", { name: "Imagen 1" }));
  });

  it("«Inmueble» i «Financiación» mostren les dades actuals", async () => {
    const u = user();
    await openForm();

    await u.click(continueButton());
    expect(screen.getByRole("button", { name: /Finalidad/ })).toHaveTextContent("Construcción");
    expect(screen.getByRole("button", { name: /Uso previsto/ })).toHaveTextContent("Venta");
    expect(screen.getByRole("button", { name: /Tipo de activo/ })).toHaveTextContent("Residencial");
    expect(screen.getByLabelText("Superficie (m²)")).toHaveValue("1.250,5");
    expect(screen.getByLabelText("Viviendas previstas")).toHaveValue("12");

    await u.click(continueButton());
    expect(screen.getByLabelText(/Objetivo de financiación/)).toHaveValue("1.000.000,00");
    expect(screen.getByLabelText(/Aportación mínima/)).toHaveValue("500,00");
    expect(screen.getByLabelText("Fecha límite de financiación")).toHaveValue("2099-01-31T23:59");
    expect(screen.getByLabelText(/Tu aportación inicial/)).toHaveValue("100.000,00");
  });

  it("una empresarial obre «Editar oportunidad empresarial» amb el pas «Empresa»", async () => {
    const u = user();
    editable = BUSINESS;
    await openForm("/my-opportunities/40/edit");

    expect(screen.getByRole("heading", { level: 1, name: "Editar oportunidad empresarial" })).toBeInTheDocument();
    await u.click(continueButton());
    expect(stepHeading()).toHaveTextContent("Empresa");
    expect(screen.getByRole("button", { name: /Sector/ })).toHaveTextContent("Alimentación y bebidas");
    expect(screen.getByLabelText(/Valoración previa/)).toHaveValue("1.350.000,00");
  });

  it("indica que s'està carregant", () => {
    get.mockReturnValue(new Promise(() => {}));
    renderAt("/my-opportunities/31/edit");

    expect(screen.getByRole("status")).toHaveTextContent("Cargando la oportunidad…");
  });

  it("una oportunitat que ja no es pot editar no obre el formulari", async () => {
    editable = { ...REAL_ESTATE, can_manage: false };
    renderAt("/my-opportunities/31/edit");

    expect(await screen.findByRole("alert")).toHaveTextContent("Esta oportunidad ya no se puede modificar o cancelar.");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a mis oportunidades" })).toHaveAttribute("href", "/my-opportunities");
  });

  it("la d'una altra entitat o inexistent (404) no es pot editar", async () => {
    editable = new ApiError("Opportunity not found", 404, null);
    renderAt("/my-opportunities/31/edit");

    expect(await screen.findByRole("alert")).toHaveTextContent("Esta oportunidad no existe o no está disponible.");
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("un identificador que no és vàlid no fa cap petició", () => {
    renderAt("/my-opportunities/abc/edit");

    expect(screen.getByRole("alert")).toHaveTextContent("Esta oportunidad no existe o no está disponible.");
    expect(get).not.toHaveBeenCalled();
  });

  it("si la càrrega falla, permet tornar-ho a provar", async () => {
    const u = user();
    editable = new ApiError("Internal Server Error", 500, null);
    renderAt("/my-opportunities/31/edit");

    expect(await screen.findByRole("alert")).toHaveTextContent("No se ha podido cargar la oportunidad.");
    editable = REAL_ESTATE;
    await u.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Editar oportunidad inmobiliaria" })).toBeInTheDocument();
  });

  it("si el backend no reconeix l'entitat promotora (403), mostra l'avís de secció reservada", async () => {
    editable = new ApiError("A promoting entity is required", 403, null);
    renderAt("/my-opportunities/31/edit");

    expect(await screen.findByRole("heading", { name: "Sección solo para entidades promotoras" })).toBeInTheDocument();
  });
});

describe("validar i desar", () => {
  it("aplica les validacions de la creació: un títol buit mostra l'error al camp i no continua", async () => {
    const u = user();
    await openForm();

    await u.clear(titleField());
    await u.click(continueButton());

    expect(stepHeading()).toHaveTextContent("Información general");
    expect(titleField()).toHaveAccessibleDescription("Introduce el título.");
    expect(patch).not.toHaveBeenCalled();
  });

  it("sense imatges no continua", async () => {
    const u = user();
    await openForm();

    await u.click(screen.getByRole("button", { name: "Eliminar imagen 1" }));
    await u.click(screen.getByRole("button", { name: "Eliminar imagen 2" }));
    await u.click(continueButton());

    expect(screen.getByLabelText("Añadir imágenes")).toHaveAccessibleDescription(expect.stringContaining("Añade al menos una imagen."));
  });

  it("una aportació mínima superior a l'objectiu mostra l'error al camp", async () => {
    const u = user();
    await openForm();
    await u.click(continueButton());
    await u.click(continueButton());
    await screen.findByText("8.000,00 €");

    const minimum = screen.getByLabelText(/Aportación mínima/);
    await u.clear(minimum);
    await u.type(minimum, "2000000");
    await u.click(continueButton());

    expect(stepHeading()).toHaveTextContent("Financiación");
    expect(minimum).toHaveAccessibleDescription("La aportación mínima no puede superar el objetivo de financiación.");
  });

  it("augmentar l'aportació inicial només demana saldo per a la diferència", async () => {
    const u = user();
    await openForm();
    await u.click(continueButton());
    await u.click(continueButton());
    await screen.findByText("8.000,00 €");

    // 100.000 € ja reservats + 8.000 € disponibles.
    const initial = screen.getByLabelText(/Tu aportación inicial/);
    await u.clear(initial);
    await u.type(initial, "108001");
    await u.click(continueButton());
    expect(initial).toHaveAccessibleDescription(expect.stringContaining("No tienes saldo suficiente"));

    await u.clear(initial);
    await u.type(initial, "108000");
    await u.click(continueButton());
    expect(stepHeading()).toHaveTextContent("Revisión");
  });

  it("desa només el que ha canviat i torna a Mis oportunidades amb «Cambios guardados correctamente.»", async () => {
    const u = user();
    await openForm();

    await u.clear(titleField());
    await u.type(titleField(), "Bloque de pisos en Vilassar");
    await goToReview(u);
    expect(screen.getByRole("region", { name: "Información general" })).toHaveTextContent("Bloque de pisos en Vilassar");
    // En editar no es torna a demanar la declaració de veracitat.
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Cambios guardados correctamente.")).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/my-opportunities$/);
    expect(patch).toHaveBeenCalledTimes(1);
    const [url, body] = patch.mock.calls[0];
    expect(url).toBe("/opportunities/31");
    expect(JSON.parse((body as FormData).get("metadata") as string)).toEqual({ title: "Bloque de pisos en Vilassar" });
    expect((body as FormData).getAll("images")).toEqual([]);
  });

  it("sense cap canvi «Guardar cambios» no s'activa i ho indica", async () => {
    const u = user();
    await openForm();

    await goToReview(u);

    const save = screen.getByRole("button", { name: "Guardar cambios" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription("No has realizado ningún cambio.");
    await u.click(save);
    expect(patch).not.toHaveBeenCalled();
  });

  it("mentre desa, bloqueja el formulari i no envia dues vegades", async () => {
    const u = user();
    patch.mockReturnValue(new Promise(() => {}));
    await openForm();
    await u.clear(titleField());
    await u.type(titleField(), "Otro título");
    await goToReview(u);

    await u.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(screen.getByRole("form")).toHaveAttribute("aria-busy", "true");
    fireEvent.submit(screen.getByRole("form"));
    expect(patch).toHaveBeenCalledTimes(1);
  });
});

describe("errors en desar", () => {
  const saveTitle = async (u: User) => {
    await openForm();
    await u.clear(titleField());
    await u.type(titleField(), "Otro título");
    await goToReview(u);
    await u.click(screen.getByRole("button", { name: "Guardar cambios" }));
  };

  it("si ja té aportacions d'altres comptes, mostra «Esta oportunidad ya no se puede modificar o cancelar.»", async () => {
    const u = user();
    patch.mockRejectedValue(new ApiError("Opportunity can no longer be modified", 409, null));

    await saveTitle(u);

    expect(await screen.findByRole("alert")).toHaveTextContent("Esta oportunidad ya no se puede modificar o cancelar.");
    expect(path()).toHaveTextContent(/^\/my-opportunities\/31\/edit$/);
  });

  it("si falla, mostra «No se han podido guardar los cambios. Inténtalo de nuevo.», conserva les dades i es pot tornar a provar", async () => {
    const u = user();
    patch.mockRejectedValueOnce(new ApiError("Internal Server Error", 500, null)).mockResolvedValueOnce(REAL_ESTATE);

    await saveTitle(u);

    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido guardar los cambios. Inténtalo de nuevo.");
    expect(screen.getByRole("region", { name: "Información general" })).toHaveTextContent("Otro título");
    await u.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Cambios guardados correctamente.")).toBeInTheDocument();
    expect(patch).toHaveBeenCalledTimes(2);
  });

  it("l'error desapareix en tornar a un pas anterior", async () => {
    const u = user();
    patch.mockRejectedValue(new ApiError("Internal Server Error", 500, null));
    await saveTitle(u);
    await screen.findByRole("alert");

    await u.click(screen.getByRole("button", { name: "Volver" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("descartar l'edició", () => {
  it("sense canvis, «Cancelar» torna a Mis oportunidades sense preguntar", async () => {
    const u = user();
    await openForm();

    await u.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/my-opportunities$/);
  });

  it("amb canvis, «Cancelar» demana confirmació i «Seguir editando» conserva els canvis", async () => {
    const u = user();
    await openForm();
    await u.clear(titleField());
    await u.type(titleField(), "Otro título");

    await u.click(screen.getByRole("button", { name: "Cancelar" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByRole("heading", { name: "¿Descartar los cambios?" })).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Los cambios que has realizado no se guardarán.");

    await u.click(within(dialog).getByRole("button", { name: "Seguir editando" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(titleField()).toHaveValue("Otro título");
    expect(path()).toHaveTextContent(/^\/my-opportunities\/31\/edit$/);
  });

  it("«Descartar cambios» torna a Mis oportunidades sense desar", async () => {
    const u = user();
    await openForm();
    await u.click(continueButton());
    await u.clear(screen.getByLabelText("Superficie (m²)"));
    await u.type(screen.getByLabelText("Superficie (m²)"), "900");

    await u.click(screen.getByRole("button", { name: "Cancelar" }));
    await u.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Descartar cambios" }));

    expect(path()).toHaveTextContent(/^\/my-opportunities$/);
    expect(patch).not.toHaveBeenCalled();
    expect(screen.queryByText("Cambios guardados correctamente.")).not.toBeInTheDocument();
  });

  it("«Volver a mis oportunidades» amb canvis també demana confirmació", async () => {
    const u = user();
    await openForm();
    await u.click(screen.getByRole("button", { name: "Eliminar imagen 2" }));

    await u.click(screen.getByRole("button", { name: "Volver a mis oportunidades" }));

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/my-opportunities\/31\/edit$/);
  });

  it("si es torna a escriure el valor original, ja no hi ha res a descartar", async () => {
    const u = user();
    await openForm();
    await u.type(titleField(), "!");
    await u.type(titleField(), "{Backspace}");

    await u.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(path()).toHaveTextContent(/^\/my-opportunities$/);
  });
});

describe("sortir de l'edició per un enllaç de fora del formulari", () => {
  const outsideLink = () => within(screen.getByRole("navigation", { name: "Navegación" })).getByRole("link", { name: "Oportunidades" });

  it("sense canvis, l'enllaç navega sense preguntar", async () => {
    const u = user();
    await openForm();

    await u.click(outsideLink());

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Listado de oportunidades" })).toBeInTheDocument();
  });

  it("amb canvis, demana confirmació i «Seguir editando» manté la pàgina i els canvis", async () => {
    const u = user();
    await openForm();
    await u.clear(titleField());
    await u.type(titleField(), "Otro título");

    await u.click(outsideLink());
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByRole("heading", { name: "¿Descartar los cambios?" })).toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/my-opportunities\/31\/edit$/);

    await u.click(within(dialog).getByRole("button", { name: "Seguir editando" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(titleField()).toHaveValue("Otro título");
    expect(path()).toHaveTextContent(/^\/my-opportunities\/31\/edit$/);
  });

  it("«Descartar cambios» va on portava l'enllaç, sense desar", async () => {
    const u = user();
    await openForm();
    await u.click(continueButton());
    await u.clear(screen.getByLabelText("Superficie (m²)"));
    await u.type(screen.getByLabelText("Superficie (m²)"), "900");

    await u.click(outsideLink());
    await u.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Descartar cambios" }));

    expect(path()).toHaveTextContent(/^\/opportunities$/);
    expect(screen.getByRole("heading", { name: "Listado de oportunidades" })).toBeInTheDocument();
    expect(patch).not.toHaveBeenCalled();
  });

  it("si es desfan els canvis, l'enllaç torna a navegar sense preguntar", async () => {
    const u = user();
    await openForm();
    await u.type(titleField(), "!");
    await u.type(titleField(), "{Backspace}");

    await u.click(outsideLink());

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(path()).toHaveTextContent(/^\/opportunities$/);
  });
});
