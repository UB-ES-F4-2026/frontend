import { describe, expect, it } from "vitest";
import { formatPhone } from "../src/pages/my-data/formatPhone";

describe("formatPhone: telèfon E.164 del backend per mostrar a «Mis datos»", () => {
  it.each([
    ["un mòbil espanyol, agrupat com al registre", "+34612345678", "+34 612 345 678"],
    ["un fix espanyol", "+34934123456", "+34 934 123 456"],
    ["un número amb prefix d'una xifra", "+12025550123", "+1 2025550123"],
    ["un número amb prefix de tres xifres", "+351912345678", "+351 912345678"],
    ["un número espanyol que no té nou xifres, sense agrupar", "+3461234567", "+34 61234567"],
  ])("separa el prefix d'%s", (_label, phone, expected) => {
    expect(formatPhone(phone)).toBe(expected);
  });

  it.each([
    ["sense prefix internacional", "612345678"],
    ["amb espais", "+34 612 345 678"],
    ["amb un prefix desconegut", "+999123456"],
    ["que només és un prefix", "+34"],
  ])("mostra tal qual un telèfon %s", (_label, phone) => {
    expect(formatPhone(phone)).toBe(phone);
  });
});
