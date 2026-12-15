import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyOpportunitiesPage from "../src/pages/my-opportunities/MyOpportunitiesPage";
import { ApiError, fintechGet, fintechPost } from "../src/service/api";
import { useAuthStore } from "../src/store/useAuthStore";
import { EDIT_ERRORS, useOpportunityEditStore } from "../src/store/useOpportunityEditStore";
import { useWalletStore } from "../src/store/useWalletStore";
import {
  useOpportunityStore,
  type PromoterOpportunities,
  type PromoterOpportunity,
} from "../src/store/useOpportunityStore";

// Pàgina i stores reals; només simulem les crides a l'API.
vi.mock("../src/service/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/service/api")>(),
  fintechGet: vi.fn(),
  fintechPost: vi.fn(),
}));

const get = vi.mocked(fintechGet);
const post = vi.mocked(fintechPost);
const promoter = { id: 2, email: "promotora@example.com", created_at: "2026-10-27T10:00:00Z", is_promoter: true };

const opportunity = (overrides: Partial<PromoterOpportunity>): PromoterOpportunity => ({
  id: 1,
  title: "Oportunidad",
  type: "real_estate",
  funding_status: "in_funding",
  target_amount_cents: 10_000_000,
  committed_cents: 0,
  investors_count: 0,
  deadline: "2027-01-31T22:59:00Z",
  date_published: "2026-11-02T09:00:00Z",
  created_at: "2026-11-01T09:00:00Z",
  is_public: true,
  can_publish_announcements: true,

  can_manage: false,
  acquisition_completed_at: null,
  can_distribute: false,
  ...overrides,
});

// Les oportunitats del mockup, en l'ordre en què les envia el backend (la més recent primer).
const PENDING = opportunity({
  id: 9,
  title: "Local comercial en Sabadell",
  funding_status: "pending_review",
  target_amount_cents: 15_000_000,
  committed_cents: 500_000,
  investors_count: 1,
  deadline: "2027-01-31T22:59:00Z",
  date_published: null,
  created_at: "2026-11-12T10:00:00Z",
  is_public: false,
  can_publish_announcements: false,
});
const IN_FUNDING = opportunity({
  id: 7,
  title: "Piso en Girona",
  target_amount_cents: 7_200_000,
  committed_cents: 4_510_000,
  investors_count: 14,
  deadline: "2026-12-15T22:59:00Z",
  date_published: "2026-11-02T09:00:00Z",
});
const FUNDED = opportunity({
  id: 3,
  title: "Rehabilitación de edificio en Lleida",
  funding_status: "funded",
  target_amount_cents: 40_000_000,
  committed_cents: 40_000_000,
  investors_count: 120,
  deadline: "2026-11-30T22:59:00Z",
  date_published: "2026-10-20T09:00:00Z",
});
const EXPIRED = opportunity({
  id: 4,
  title: "Nave logística en Reus",
  funding_status: "expired",
  target_amount_cents: 20_000_000,
  committed_cents: 3_000_000,
  investors_count: 9,
  deadline: "2026-10-31T22:59:00Z",
  date_published: "2026-09-01T09:00:00Z",
});

const MOCKUP: PromoterOpportunities = {
  summary: { committed_cents: 47_510_000, published_count: 3, in_funding_count: 1, pending_review_count: 1 },
  opportunities: [PENDING, IN_FUNDING, FUNDED, EXPIRED],
};

const EMPTY: PromoterOpportunities = {
  summary: { committed_cents: 0, published_count: 0, in_funding_count: 0, pending_review_count: 0 },
  opportunities: [],
};

let response: PromoterOpportunities | Error;

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

const renderPage = (state: unknown = null) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: "/my-opportunities", state }]}>
      <Routes>
        <Route path="/my-opportunities" element={<MyOpportunitiesPage />} />
        <Route path="/my-opportunities/:id/edit" element={<h1>Edición</h1>} />
        <Route path="/opportunities/real-estate/:id" element={<h1>Detalle inmobiliario</h1>} />
        <Route path="/opportunities/equity/:id" element={<h1>Detalle empresarial</h1>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );

const stat = (label: string) => within(screen.getByLabelText("Resumen")).getByText(label).nextElementSibling;

beforeEach(() => {
  vi.resetAllMocks();
  useOpportunityStore.setState(useOpportunityStore.getInitialState(), true);
  useAuthStore.setState({ active_account: promoter, sessionChecked: true });
  response = MOCKUP;
  get.mockImplementation(async (url: string) => {
    if (url === "/me/opportunities") {
      if (response instanceof Error) throw response;
      return response;
    }
    if (url === "/promotingentity") {
      return [
        { user_id: 1, legal_name: "Otra Entidad SL" },
        { user_id: 2, legal_name: "Promociones Ejemplo SL" },
      ];
    }
    throw new Error(`Petició inesperada: ${url}`);
  });
});

describe("Mis oportunidades: resum", () => {
  it("consulta les oportunitats de l'entitat i mostra el seu nom", async () => {
    renderPage();

    expect(await screen.findByText("Promociones Ejemplo SL")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/me/opportunities", expect.anything());
    expect(screen.queryByText("Otra Entidad SL")).not.toBeInTheDocument();
  });

  it("mostra el capital compromès, les publicades, les que estan en finançament i les pendents", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(stat("Capital comprometido")).toHaveTextContent("475.100,00 €");
    expect(stat("Oportunidades publicadas")).toHaveTextContent("3");
    expect(stat("En financiación")).toHaveTextContent("1");
    expect(stat("Pendientes de revisión")).toHaveTextContent("1");
  });

  it("es mostra encara que no es pugui consultar el nom de l'entitat", async () => {
    get.mockImplementation(async (url: string) => {
      if (url === "/me/opportunities") return MOCKUP;
      throw new ApiError("Internal Server Error", 500, null);
    });
    renderPage();

    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
    expect(screen.queryByText("Promociones Ejemplo SL")).not.toBeInTheDocument();
  });
});

describe("Mis oportunidades: llista", () => {
  it("mostra les oportunitats en l'ordre del backend, de la més recent a la més antiga", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(screen.getAllByRole("article").map((item) => within(item).getByRole("heading").textContent)).toEqual([
      "Local comercial en Sabadell",
      "Piso en Girona",
      "Rehabilitación de edificio en Lleida",
      "Nave logística en Reus",
    ]);
  });

  it("mostra el tipus, la data de publicació, l'estat, el progrés, els inversors i la data límit", async () => {
    renderPage();
    const item = await screen.findByRole("article", { name: "Piso en Girona" });

    expect(item).toHaveTextContent("Inmobiliaria");
    expect(item).toHaveTextContent(/Publicada el 2 nov\.? 2026/);
    expect(item).toHaveTextContent("En financiación");
    expect(item).toHaveTextContent("45.100,00 € de 72.000,00 € · 62,6 %");
    expect(within(item).getByRole("progressbar", { name: "Financiación" })).toHaveAttribute("aria-valuenow", "63");
    expect(within(item).getByText("Inversores").nextElementSibling).toHaveTextContent(/^14$/);
    expect(within(item).getByText("Fecha límite").nextElementSibling).toHaveTextContent(/^15 dic\.? 2026$/);
  });

  it.each([
    ["Rehabilitación de edificio en Lleida", "Financiación completada"],
    ["Nave logística en Reus", "Plazo finalizado"],
    ["Local comercial en Sabadell", "Pendiente de revisión"],
  ])("«%s» continua a la llista amb l'indicador «%s»", async (title, label) => {
    renderPage();

    expect(within(await screen.findByRole("article", { name: title })).getByText(label)).toBeInTheDocument();
  });

  it("una oportunitat tancada mostra «Oportunidad cerrada»", async () => {
    response = {
      summary: { committed_cents: 1_000_000, published_count: 1, in_funding_count: 0, pending_review_count: 0 },
      opportunities: [opportunity({ id: 5, type: "equity", title: "Cervecera artesana en Girona", funding_status: "closed" })],
    };
    renderPage();

    const item = await screen.findByRole("article", { name: "Cervecera artesana en Girona" });
    expect(item).toHaveTextContent("Oportunidad cerrada");
    expect(item).toHaveTextContent("Empresarial");
  });

  it("la pendent de revisió mostra la data de creació i no té enllaç al detall", async () => {
    renderPage();
    const item = await screen.findByRole("article", { name: "Local comercial en Sabadell" });

    expect(item).toHaveTextContent(/Creada el 12 nov\.? 2026/);
    expect(within(item).queryByRole("link")).not.toBeInTheDocument();
  });

  it("la barra de progrés no passa del 100 %", async () => {
    response = {
      ...MOCKUP,
      opportunities: [opportunity({ title: "Sobrefinanciada", funding_status: "funded", target_amount_cents: 100, committed_cents: 150 })],
    };
    renderPage();

    const item = await screen.findByRole("article", { name: "Sobrefinanciada" });
    expect(within(item).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });
});

describe("Mis oportunidades: anar al detall", () => {
  it("el títol obre el detall immobiliari", async () => {
    const user = userEvent.setup();
    renderPage();

    const link = within(await screen.findByRole("article", { name: "Piso en Girona" })).getByRole("link", { name: "Piso en Girona" });
    expect(link).toHaveAttribute("href", "/opportunities/real-estate/7");
    await user.click(link);

    expect(screen.getByRole("heading", { name: "Detalle inmobiliario" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/opportunities\/real-estate\/7$/);
  });

  it("el títol d'una empresarial obre el seu detall", async () => {
    response = {
      ...MOCKUP,
      opportunities: [opportunity({ id: 5, type: "equity", title: "Cervecera artesana en Girona" })],
    };
    renderPage();

    const item = await screen.findByRole("article", { name: "Cervecera artesana en Girona" });
    expect(within(item).getByRole("link")).toHaveAttribute("href", "/opportunities/equity/5");
  });
});

describe("Mis oportunidades: sense oportunitats publicades", () => {
  it("mostra «Aún no has publicado ninguna oportunidad» sense resum ni llista", async () => {
    response = EMPTY;
    renderPage();

    expect(await screen.findByRole("heading", { name: "Aún no has publicado ninguna oportunidad" })).toBeInTheDocument();
    expect(screen.queryByText("Capital comprometido")).not.toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("si només n'hi ha de pendents de revisió, també les llista", async () => {
    response = {
      summary: { committed_cents: 0, published_count: 0, in_funding_count: 0, pending_review_count: 1 },
      opportunities: [PENDING],
    };
    renderPage();

    expect(await screen.findByRole("heading", { name: "Aún no has publicado ninguna oportunidad" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Local comercial en Sabadell" })).toBeInTheDocument();
    expect(stat("Pendientes de revisión")).toHaveTextContent("1");
  });

  it("amb oportunitats publicades no mostra el missatge", async () => {
    renderPage();
    await screen.findByText("Piso en Girona");

    expect(screen.queryByText("Aún no has publicado ninguna oportunidad")).not.toBeInTheDocument();
  });
});

describe("Mis oportunidades: càrrega i errors", () => {
  it("indica que s'estan carregant les oportunitats", () => {
    get.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByText("Cargando tus oportunidades…")).toBeInTheDocument();
  });

  it("si la consulta falla, mostra l'error i permet tornar-ho a provar", async () => {
    const user = userEvent.setup();
    response = new ApiError("Internal Server Error", 500, null);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se han podido cargar tus oportunidades.");
    response = MOCKUP;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("si el backend no reconeix l'entitat promotora (403), mostra l'avís de secció reservada", async () => {
    response = new ApiError("A promoting entity is required", 403, null);
    renderPage();

    expect(await screen.findByRole("heading", { name: "Sección solo para entidades promotoras" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute("href", "/");
  });

  it("manté el botó «Crear oportunidad» (US06.1)", async () => {
    renderPage();

    expect(await screen.findByRole("button", { name: "Crear oportunidad" })).toBeInTheDocument();
  });
});

describe("Mis oportunidades: publicar novedad (US06.3)", () => {
  it("conserva editar i cancel·lar quan la mateixa oportunitat també admet novetats", async () => {
    response = { ...MOCKUP, opportunities: [opportunity({ id: 7, title: "Piso en Girona", can_manage: true, can_publish_announcements: true })] };
    renderPage();
    const item = within(await screen.findByRole("article", { name: "Piso en Girona" }));
    expect(item.getByRole("link", { name: "Editar" })).toHaveAttribute("href", "/my-opportunities/7/edit");
    expect(item.getByRole("button", { name: "Cancelar oportunidad" })).toBeEnabled();
    expect(item.getByRole("button", { name: "Publicar novedad en Piso en Girona" })).toBeEnabled();
  });
  const TITLE = "Avance de las obras";
  const MESSAGE = "Las obras de rehabilitación han comenzado.";
  const PUBLISHED = { id: 12, opportunity_id: 7, title: TITLE, message: MESSAGE, published_at: "2026-12-07T18:42:10Z" };

  const openForm = async (user: ReturnType<typeof userEvent.setup>, title = "Piso en Girona") => {
    renderPage();
    const item = await screen.findByRole("article", { name: title });
    await user.click(within(item).getByRole("button", { name: `Publicar novedad en ${title}` }));
    return screen.getByRole("dialog");
  };

  const fill = async (user: ReturnType<typeof userEvent.setup>, title: string, message: string) => {
    if (title) await user.type(screen.getByRole("textbox", { name: /Título/ }), title);
    if (message) await user.type(screen.getByRole("textbox", { name: /Mensaje/ }), message);
  };

  it("mostra «Publicar novedad» només a les oportunitats que admeten novetats", async () => {
    response = {
      ...MOCKUP,
      opportunities: [PENDING, IN_FUNDING, opportunity({ id: 5, title: "Oficinas cerradas", funding_status: "closed", can_publish_announcements: false })],
    };
    renderPage();

    const allowed = await screen.findByRole("article", { name: "Piso en Girona" });
    expect(within(allowed).getByRole("button", { name: "Publicar novedad en Piso en Girona" })).toHaveTextContent("Publicar novedad");
    for (const title of ["Local comercial en Sabadell", "Oficinas cerradas"]) {
      expect(within(screen.getByRole("article", { name: title })).queryByRole("button")).not.toBeInTheDocument();
    }
  });

  it("l'acció s'afegeix a la tarjeta sense treure'n cap dada", async () => {
    renderPage();
    const item = await screen.findByRole("article", { name: "Piso en Girona" });

    expect(within(item).getByText("Inversores").nextElementSibling).toHaveTextContent(/^14$/);
    expect(within(item).getByText("Fecha límite")).toBeInTheDocument();
    expect(within(item).getByRole("progressbar", { name: "Financiación" })).toBeInTheDocument();
    expect(within(item).getByRole("link", { name: "Piso en Girona" })).toBeInTheDocument();
  });

  it("obre el formulari amb el nom de l'oportunitat, «Título», «Mensaje», «Cancelar» i «Publicar novedad»", async () => {
    const user = userEvent.setup();
    const dialog = await openForm(user);

    expect(within(dialog).getByRole("heading", { name: "Publicar novedad" })).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "Oportunidad" })).toHaveValue("Piso en Girona");
    expect(within(dialog).getByRole("textbox", { name: "Oportunidad" })).toHaveAttribute("readonly");
    expect(within(dialog).getByRole("textbox", { name: /Título/ })).toBeRequired();
    expect(within(dialog).getByRole("textbox", { name: /Mensaje/ })).toBeRequired();
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Publicar novedad" })).toBeInTheDocument();
  });

  it("limita el títol a 150 caràcters i el missatge a 5000", async () => {
    const user = userEvent.setup();
    const dialog = await openForm(user);

    expect(within(dialog).getByRole("textbox", { name: /Título/ })).toHaveAttribute("maxlength", "150");
    expect(within(dialog).getByRole("textbox", { name: /Mensaje/ })).toHaveAttribute("maxlength", "5000");
  });

  it.each([
    ["sense títol ni missatge", "", "", ["Título", "Mensaje"]],
    ["sense títol", "", MESSAGE, ["Título"]],
    ["sense missatge", TITLE, "", ["Mensaje"]],
    ["amb camps només d'espais", "   ", "   ", ["Título", "Mensaje"]],
  ])("%s mostra «Este campo es obligatorio.» sota cada camp buit i no publica", async (_case, title, message, invalid) => {
    const user = userEvent.setup();
    await openForm(user);
    await fill(user, title, message);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    for (const label of ["Título", "Mensaje"]) {
      const field = screen.getByRole("textbox", { name: new RegExp(label) });
      if (invalid.includes(label)) {
        expect(field).toHaveAttribute("aria-invalid", "true");
        expect(field).toHaveAccessibleDescription("Este campo es obligatorio.");
      } else {
        expect(field).not.toHaveAttribute("aria-invalid", "true");
      }
    }
    expect(screen.getAllByText("Este campo es obligatorio.")).toHaveLength(invalid.length);
    expect(post).not.toHaveBeenCalled();
  });

  it("l'error d'un camp desapareix en escriure-hi", async () => {
    const user = userEvent.setup();
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    await user.type(screen.getByRole("textbox", { name: /Título/ }), "A");

    expect(screen.getAllByText("Este campo es obligatorio.")).toHaveLength(1);
  });

  it("publica el títol i el missatge sense espais als extrems i torna a la llista amb «Novedad publicada correctamente.»", async () => {
    const user = userEvent.setup();
    post.mockResolvedValue(PUBLISHED);
    await openForm(user);
    await fill(user, `  ${TITLE} `, `${MESSAGE}  `);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(post).toHaveBeenCalledExactlyOnceWith("/opportunities/7/announcements", { title: TITLE, message: MESSAGE }, { skipSessionRedirect: true });
    expect((await screen.findByText("Novedad publicada correctamente.")).closest("[role='status']")).not.toBeNull();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mis oportunidades" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-opportunities$/);
  });

  it("l'avís entra a una regió `status` que ja existia, perquè els lectors de pantalla l'anunciïn", async () => {
    const user = userEvent.setup();
    post.mockResolvedValue(PUBLISHED);
    renderPage();
    await screen.findByRole("article", { name: "Piso en Girona" });
    // L'única regió `status` buida de la pàgina és la de l'avís.
    const [region, ...others] = screen.getAllByRole("status").filter((element) => element.childNodes.length === 0);
    expect(others).toHaveLength(0);
    expect(region).toBeEmptyDOMElement();

    await user.click(screen.getByRole("button", { name: "Publicar novedad en Piso en Girona" }));
    await fill(user, TITLE, MESSAGE);
    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(await within(region).findByText("Novedad publicada correctamente.")).toBeInTheDocument();
    expect(region).toBeInTheDocument();
  });

  it("en publicar desplaça la pàgina fins a l'avís si no es veu, perquè en mòbil queda molt per sobre del botó", async () => {
    // jsdom no implementa scrollIntoView.
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const user = userEvent.setup();
      post.mockResolvedValue(PUBLISHED);
      await openForm(user);
      await fill(user, TITLE, MESSAGE);
      expect(scrollIntoView).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

      const notice = await screen.findByText("Novedad publicada correctamente.");
      expect(scrollIntoView).toHaveBeenCalledOnce();
      expect(scrollIntoView.mock.contexts[0]).toBe(notice.closest("[role='status']"));
      expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: "nearest" }));
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  it("mentre es publica bloqueja els botons i no envia dues vegades", async () => {
    const user = userEvent.setup();
    let resolve!: (value: unknown) => void;
    post.mockReturnValue(new Promise((done) => { resolve = done; }));
    await openForm(user);
    await fill(user, TITLE, MESSAGE);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(screen.getByRole("form", { name: "Publicar novedad" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Publicando…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    await user.keyboard("{Enter}");
    resolve(PUBLISHED);

    expect(await screen.findByText("Novedad publicada correctamente.")).toBeInTheDocument();
    expect(post).toHaveBeenCalledOnce();
  });

  it("si la publicació falla, mostra l'error i conserva el títol i el missatge", async () => {
    const user = userEvent.setup();
    post.mockRejectedValue(new ApiError("Opportunity does not accept announcements", 409, null));
    await openForm(user);
    await fill(user, TITLE, MESSAGE);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent(
      "No se ha podido publicar la novedad. Inténtalo de nuevo.",
    );
    expect(screen.getByRole("textbox", { name: /Título/ })).toHaveValue(TITLE);
    expect(screen.getByRole("textbox", { name: /Mensaje/ })).toHaveValue(MESSAGE);
    expect(screen.queryByText("Novedad publicada correctamente.")).not.toBeInTheDocument();
  });

  it("després d'un error es pot tornar a publicar el mateix formulari", async () => {
    const user = userEvent.setup();
    post.mockRejectedValueOnce(new ApiError("Internal Server Error", 500, null)).mockResolvedValueOnce(PUBLISHED);
    await openForm(user);
    await fill(user, TITLE, MESSAGE);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));
    await within(screen.getByRole("dialog")).findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(await screen.findByText("Novedad publicada correctamente.")).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenLastCalledWith("/opportunities/7/announcements", { title: TITLE, message: MESSAGE }, { skipSessionRedirect: true });
  });

  it("un 422 del backend marca el camp rebutjat amb «Este campo es obligatorio.»", async () => {
    const user = userEvent.setup();
    post.mockRejectedValue(new ApiError("HTTP Error 422", 422, { detail: [{ loc: ["body", "message"], msg: "String should have at least 1 character" }] }));
    await openForm(user);
    await fill(user, TITLE, MESSAGE);

    await user.click(screen.getByRole("button", { name: "Publicar novedad" }));

    expect(await screen.findByText("Este campo es obligatorio.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Mensaje/ })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("textbox", { name: /Título/ })).not.toHaveAttribute("aria-invalid", "true");
    expect(within(screen.getByRole("dialog")).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("«Cancelar» torna a la llista sense publicar res", async () => {
    const user = userEvent.setup();
    await openForm(user);
    await fill(user, TITLE, MESSAGE);

    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Piso en Girona" })).toBeInTheDocument();
    expect(screen.queryByText("Novedad publicada correctamente.")).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("en tornar a obrir-lo després de cancel·lar, el formulari és buit", async () => {
    const user = userEvent.setup();
    await openForm(user);
    await fill(user, TITLE, MESSAGE);
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    await user.click(screen.getByRole("button", { name: "Publicar novedad en Piso en Girona" }));

    expect(screen.getByRole("textbox", { name: /Título/ })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: /Mensaje/ })).toHaveValue("");
  });
});

describe("Mis oportunidades: accions de gestió (US06.2)", () => {
  // El backend calcula `can_manage`: pendent de revisió o en finançament i sense aportacions
  // vigents d'altres comptes (les de la mateixa entitat no compten).
  const MANAGEABLE: PromoterOpportunities = {
    ...MOCKUP,
    opportunities: [
      { ...PENDING, can_manage: true },
      opportunity({ id: 8, title: "Nave en Terrassa", investors_count: 1, committed_cents: 500_000, can_manage: true }),
      { ...IN_FUNDING, can_manage: false },
      FUNDED,
      EXPIRED,
    ],
  };

  it("mostra «Editar» i «Cancelar oportunidad» només a les gestionables, també a les pendents de revisió", async () => {
    response = MANAGEABLE;
    renderPage();
    await screen.findByText("Piso en Girona");

    const card = (title: string) => within(screen.getByRole("article", { name: title }));
    const edit = (title: string) => card(title).queryByRole("link", { name: "Editar" });
    const cancel = (title: string) => card(title).queryByRole("button", { name: "Cancelar oportunidad" });
    expect(edit("Local comercial en Sabadell")).toHaveAttribute("href", "/my-opportunities/9/edit");
    expect(edit("Nave en Terrassa")).toHaveAttribute("href", "/my-opportunities/8/edit");
    expect(cancel("Local comercial en Sabadell")).toBeInTheDocument();
    expect(cancel("Nave en Terrassa")).toBeInTheDocument();
    for (const title of ["Piso en Girona", "Rehabilitación de edificio en Lleida", "Nave logística en Reus"]) {
      expect(edit(title)).not.toBeInTheDocument();
      expect(cancel(title)).not.toBeInTheDocument();
    }
  });

  it("cada acció es descriu amb el títol de la seva oportunitat", async () => {
    response = MANAGEABLE;
    renderPage();

    const article = await screen.findByRole("article", { name: "Local comercial en Sabadell" });
    expect(within(article).getByRole("link", { name: "Editar" })).toHaveAccessibleDescription("Local comercial en Sabadell");
    expect(within(article).getByRole("button", { name: "Cancelar oportunidad" })).toHaveAccessibleDescription(
      "Local comercial en Sabadell",
    );
  });

  it("«Editar» obre l'edició de l'oportunitat", async () => {
    const user = userEvent.setup();
    response = MANAGEABLE;
    renderPage();

    const article = await screen.findByRole("article", { name: "Nave en Terrassa" });
    await user.click(within(article).getByRole("link", { name: "Editar" }));

    expect(screen.getByRole("heading", { name: "Edición" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ruta actual")).toHaveTextContent(/^\/my-opportunities\/8\/edit$/);
  });

  it("en tornar d'una edició desada mostra «Cambios guardados correctamente.»", async () => {
    renderPage({ editedOpportunity: true });

    // Un avís que s'anuncia (role="status") i que es manté un cop carregada la llista.
    expect(screen.getByText("Cambios guardados correctamente.").closest("[role='status']")).not.toBeNull();
    expect(await screen.findByText("Piso en Girona")).toBeInTheDocument();
    expect(screen.getByText("Cambios guardados correctamente.")).toBeInTheDocument();
  });

  it("sense venir d'una edició no mostra l'avís", async () => {
    renderPage({ editedOpportunity: "sí" });
    await screen.findByText("Piso en Girona");

    expect(screen.queryByText("Cambios guardados correctamente.")).not.toBeInTheDocument();
  });
});

describe("Mis oportunidades: oportunitat rebutjada (US07.1)", () => {
  // Tal com l'envia el backend: sense publicar, amb l'aportació inicial ja retornada i no gestionable.
  const REJECTED = opportunity({
    id: 12,
    title: "Residencial del Barri Vell",
    funding_status: "rejected",
    committed_cents: 0,
    date_published: null,
    created_at: "2026-11-10T10:00:00Z",
    is_public: false,
    can_publish_announcements: false,
    can_manage: false,
  });

  it("es mostra «Rechazada», sense enllaç al detall ni cap acció", async () => {
    response = { ...MOCKUP, opportunities: [REJECTED, { ...PENDING, can_manage: true }] };
    renderPage();

    const card = within(await screen.findByRole("article", { name: "Residencial del Barri Vell" }));
    expect(card.getByText("Rechazada")).toBeInTheDocument();
    expect(card.getByText("Creada el 10 nov 2026")).toBeInTheDocument();
    expect(card.queryByRole("link")).not.toBeInTheDocument();
    expect(card.queryByRole("button")).not.toBeInTheDocument();
    // La pendent de revisió continua gestionable.
    expect(within(screen.getByRole("article", { name: "Local comercial en Sabadell" })).getByRole("link", { name: "Editar" }))
      .toBeInTheDocument();
  });
});

describe("Mis oportunidades: cancel·lar una oportunitat (US06.2)", () => {
  // Gestionables: una pendent de revisió sense imports i una en finançament amb l'aportació de l'entitat.
  const LOCAL = { ...PENDING, committed_cents: 0, investors_count: 0, can_manage: true };
  const NAVE = opportunity({ id: 8, title: "Nave en Terrassa", investors_count: 1, committed_cents: 500_000, can_manage: true });
  const BEFORE: PromoterOpportunities = { ...MOCKUP, opportunities: [LOCAL, NAVE, IN_FUNDING, FUNDED, EXPIRED] };
  // El backend ja no llista les cancel·lades.
  const WITHOUT_NAVE: PromoterOpportunities = {
    summary: { committed_cents: 47_010_000, published_count: 2, in_funding_count: 0, pending_review_count: 1 },
    opportunities: [LOCAL, IN_FUNDING, FUNDED, EXPIRED],
  };

  const dialog = () => within(screen.getByRole("alertdialog", { name: "Cancelar oportunidad" }));
  const confirmButton = () => dialog().getByRole("button", { name: /Confirmar cancelación|Cancelando…/ });
  const listRequests = () => get.mock.calls.filter(([url]) => url === "/me/opportunities").length;
  const walletRequests = () => get.mock.calls.filter(([url]) => url === "/me/wallet").length;
  const dialogClosed = () => waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

  const openCancel = async (title: string) => {
    const user = userEvent.setup();
    const article = await screen.findByRole("article", { name: title });
    await user.click(within(article).getByRole("button", { name: "Cancelar oportunidad" }));
    await screen.findByRole("alertdialog", { name: "Cancelar oportunidad" });
    return user;
  };

  beforeEach(() => {
    useOpportunityEditStore.setState(useOpportunityEditStore.getInitialState(), true);
    useWalletStore.getState().reset();
    useWalletStore.setState(useWalletStore.getInitialState(), true);
    response = BEFORE;
    const list = get.getMockImplementation()!;
    get.mockImplementation(async (url, options) => {
      if (url === "/me/wallet") return { available_cents: 1_000_000, committed_cents: 0, currency: "eur" };
      return list(url, options);
    });
  });

  it("«Cancelar oportunidad» obre el diàleg amb el títol, el nom de l'oportunitat, la pregunta i les dues accions", async () => {
    renderPage();
    await openCancel("Nave en Terrassa");

    expect(dialog().getByRole("heading", { name: "Cancelar oportunidad" })).toBeInTheDocument();
    expect(dialog().getByText("Nave en Terrassa")).toBeInTheDocument();
    expect(dialog().getByText("¿Seguro que quieres cancelar esta oportunidad?")).toBeInTheDocument();
    expect(dialog().getByText("El importe comprometido volverá a tu saldo disponible.")).toBeInTheDocument();
    expect(dialog().getByRole("button", { name: "Volver" })).toBeEnabled();
    expect(dialog().getByRole("button", { name: "Confirmar cancelación" })).toBeEnabled();
    // Obrir-lo no demana res.
    expect(post).not.toHaveBeenCalled();
  });

  it("sense imports compromesos no anuncia cap retorn al saldo", async () => {
    renderPage();
    await openCancel("Local comercial en Sabadell");

    expect(dialog().getByText("Local comercial en Sabadell")).toBeInTheDocument();
    expect(dialog().queryByText("El importe comprometido volverá a tu saldo disponible.")).not.toBeInTheDocument();
  });

  it.each([
    ["«Volver»", (user: ReturnType<typeof userEvent.setup>) => user.click(dialog().getByRole("button", { name: "Volver" }))],
    ["la tecla Escape", (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
  ])("%s tanca el diàleg sense cancel·lar res ni tornar a consultar la llista", async (_, close) => {
    renderPage();
    const user = await openCancel("Nave en Terrassa");

    await close(user);
    await dialogClosed();

    expect(post).not.toHaveBeenCalled();
    expect(listRequests()).toBe(1);
    expect(screen.queryByText("Oportunidad cancelada correctamente.")).not.toBeInTheDocument();
    const article = screen.getByRole("article", { name: "Nave en Terrassa" });
    expect(within(article).getByRole("button", { name: "Cancelar oportunidad" })).toBeInTheDocument();
  });

  it("«Confirmar cancelación» la cancel·la, avisa «Oportunidad cancelada correctamente.» i actualitza la llista i el saldo", async () => {
    post.mockResolvedValue({});
    renderPage();
    const user = await openCancel("Nave en Terrassa");
    response = WITHOUT_NAVE;

    await user.click(confirmButton());

    expect(post).toHaveBeenCalledWith("/opportunities/8/cancel", undefined, { skipSessionRedirect: true });
    await dialogClosed();
    expect(screen.getByText("Oportunidad cancelada correctamente.").closest("[role='status']")).not.toBeNull();
    await waitFor(() => expect(screen.queryByRole("article", { name: "Nave en Terrassa" })).not.toBeInTheDocument());
    expect(await screen.findByRole("article", { name: "Local comercial en Sabadell" })).toBeInTheDocument();
    expect(stat("Capital comprometido")).toHaveTextContent("470.100,00 €");
    expect(listRequests()).toBe(2);
    // Els imports tornen al saldo disponible: «Mi saldo» no ha de mostrar l'import anterior.
    expect(walletRequests()).toBe(1);
  });

  it("després de cancel·lar, el focus va a l'avís: el botó que havia obert el diàleg ja no hi és", async () => {
    post.mockResolvedValue({});
    renderPage();
    const user = await openCancel("Nave en Terrassa");
    response = WITHOUT_NAVE;

    await user.click(confirmButton());

    const notice = (await screen.findByText("Oportunidad cancelada correctamente.")).closest("[role='status']");
    await waitFor(() => expect(notice).toHaveFocus());
    expect(screen.queryByRole("article", { name: "Nave en Terrassa" })).not.toBeInTheDocument();
  });

  it("sense imports compromesos la cancel·la sense tornar a consultar el saldo", async () => {
    post.mockResolvedValue({});
    renderPage();
    const user = await openCancel("Local comercial en Sabadell");

    await user.click(confirmButton());

    expect(await screen.findByText("Oportunidad cancelada correctamente.")).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/opportunities/9/cancel", undefined, { skipSessionRedirect: true });
    expect(walletRequests()).toBe(0);
  });

  it("mentre es cancel·la no es pot tornar a confirmar ni tancar el diàleg", async () => {
    let finish!: (value: unknown) => void;
    post.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    renderPage();
    const user = await openCancel("Nave en Terrassa");

    await user.click(confirmButton());

    expect(confirmButton()).toHaveTextContent("Cancelando…");
    expect(confirmButton()).toBeDisabled();
    expect(dialog().getByRole("button", { name: "Volver" })).toBeDisabled();
    expect(dialog().getByText("¿Seguro que quieres cancelar esta oportunidad?").parentElement).toHaveAttribute("aria-busy", "true");
    await user.click(confirmButton());
    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);

    finish({});
    expect(await screen.findByText("Oportunidad cancelada correctamente.")).toBeInTheDocument();
  });

  it("si ja no es pot cancel·lar (409), ho explica, no ho deixa tornar a provar i en tancar torna a consultar la llista", async () => {
    post.mockRejectedValue(new ApiError("Opportunity can no longer be modified", 409, null));
    renderPage();
    const user = await openCancel("Nave en Terrassa");

    await user.click(confirmButton());

    expect(await dialog().findByRole("alert")).toHaveTextContent(EDIT_ERRORS.not_manageable);
    expect(confirmButton()).toBeDisabled();
    expect(screen.queryByText("Oportunidad cancelada correctamente.")).not.toBeInTheDocument();

    response = { ...BEFORE, opportunities: [LOCAL, { ...NAVE, investors_count: 2, can_manage: false }, IN_FUNDING, FUNDED, EXPIRED] };
    await user.click(dialog().getByRole("button", { name: "Volver" }));
    await dialogClosed();

    // La llista nova ja no ofereix les accions de gestió.
    await waitFor(() => expect(listRequests()).toBe(2));
    const article = await screen.findByRole("article", { name: "Nave en Terrassa" });
    await waitFor(() => expect(within(article).queryByRole("button", { name: "Cancelar oportunidad" })).not.toBeInTheDocument());
    expect(walletRequests()).toBe(0);
  });

  it("si falla (500), avisa «No se ha podido cancelar la oportunidad. Inténtalo de nuevo.» i es pot tornar a provar", async () => {
    post.mockRejectedValueOnce(new ApiError("Internal Server Error", 500, null)).mockResolvedValueOnce({});
    renderPage();
    const user = await openCancel("Nave en Terrassa");

    await user.click(confirmButton());

    expect(await dialog().findByRole("alert")).toHaveTextContent(EDIT_ERRORS.cancel);
    // Darrere del diàleg (fora de l'arbre accessible mentre és obert) la llista no ha canviat.
    expect(screen.getByRole("article", { name: "Nave en Terrassa", hidden: true })).toBeInTheDocument();
    expect(listRequests()).toBe(1);

    response = WITHOUT_NAVE;
    await user.click(confirmButton());

    expect(await screen.findByText("Oportunidad cancelada correctamente.")).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("en tornar a obrir el diàleg no hi queda l'error de l'intent anterior", async () => {
    post.mockRejectedValue(new ApiError("Internal Server Error", 500, null));
    renderPage();
    const user = await openCancel("Nave en Terrassa");
    await user.click(confirmButton());
    await dialog().findByRole("alert");
    await user.click(dialog().getByRole("button", { name: "Volver" }));
    await dialogClosed();

    await openCancel("Nave en Terrassa");

    expect(dialog().queryByRole("alert")).not.toBeInTheDocument();
    expect(confirmButton()).toBeEnabled();
  });

  it("l'avís de la cancel·lació substitueix el d'una edició anterior", async () => {
    post.mockResolvedValue({});
    renderPage({ editedOpportunity: true });
    const user = await openCancel("Local comercial en Sabadell");

    await user.click(confirmButton());

    expect(await screen.findByText("Oportunidad cancelada correctamente.")).toBeInTheDocument();
    expect(screen.queryByText("Cambios guardados correctamente.")).not.toBeInTheDocument();
  });
});
