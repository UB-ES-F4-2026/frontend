import { describe, expect, it } from "vitest";
import {
  ANNOUNCEMENT_MESSAGE_MAX_LENGTH,
  ANNOUNCEMENT_TITLE_MAX_LENGTH,
  checkAnnouncement,
} from "../src/pages/my-opportunities/announcementForm";

const REQUIRED = "Este campo es obligatorio.";

describe("checkAnnouncement (US06.3)", () => {
  it("un títol i un missatge vàlids es retornen sense els espais dels extrems", () => {
    expect(checkAnnouncement({ title: "  Avance de las obras ", message: "\nLas obras han comenzado.  " })).toEqual({
      value: { title: "Avance de las obras", message: "Las obras han comenzado." },
    });
  });

  it("conserva els salts de línia de dins del missatge", () => {
    expect(checkAnnouncement({ title: "Avance", message: "Primera línea.\n\nSegunda línea." })).toEqual({
      value: { title: "Avance", message: "Primera línea.\n\nSegunda línea." },
    });
  });

  it.each([
    ["sense títol", { title: "", message: "Mensaje" }, { title: REQUIRED }],
    ["sense missatge", { title: "Título", message: "" }, { message: REQUIRED }],
    ["sense cap dels dos", { title: "", message: "" }, { title: REQUIRED, message: REQUIRED }],
    ["amb camps només d'espais", { title: "   ", message: " \n\t " }, { title: REQUIRED, message: REQUIRED }],
  ])("%s marca cada camp buit amb «Este campo es obligatorio.»", (_case, draft, errors) => {
    expect(checkAnnouncement(draft)).toEqual({ errors });
  });

  it("els límits són els del backend: 150 caràcters de títol i 5000 de missatge", () => {
    expect(ANNOUNCEMENT_TITLE_MAX_LENGTH).toBe(150);
    expect(ANNOUNCEMENT_MESSAGE_MAX_LENGTH).toBe(5000);
  });
});
