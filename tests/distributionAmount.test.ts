import { afterEach, describe, expect, it, vi } from "vitest";
import { checkDistributionAmount } from "../src/pages/my-opportunities/distributionAmount";
import { newIdempotencyKey } from "../src/service/idempotency";
import { DISTRIBUTION_ERRORS } from "../src/store/useDistributionStore";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

describe("checkDistributionAmount", () => {
  const AVAILABLE = 2_500_000;

  it.each([
    ["9.300,00", 930_000],
    ["9300", 930_000],
    ["0,01", 1],
    ["25.000,00", AVAILABLE],
  ])("accepta «%s» com a %i cèntims", (text, cents) => {
    expect(checkDistributionAmount(text, AVAILABLE)).toEqual({ cents });
  });

  it.each([
    ["buit", ""],
    ["0", "0"],
    ["0,00", "0,00"],
    ["negatiu", "-5"],
    ["amb més de dos decimals", "12,345"],
    ["text", "abc"],
    ["massa gran", "99999999999999999"],
  ])("rebutja un import %s amb «Introduce un importe válido.»", (_, text) => {
    expect(checkDistributionAmount(text, AVAILABLE)).toEqual({
      error: DISTRIBUTION_ERRORS.invalid_amount,
      insufficientBalance: false,
    });
  });

  it("rebutja un import superior al saldo disponible", () => {
    expect(checkDistributionAmount("30.000,00", AVAILABLE)).toEqual({
      error: DISTRIBUTION_ERRORS.insufficient_balance,
      insufficientBalance: true,
    });
    expect(checkDistributionAmount("25.000,01", AVAILABLE)).toMatchObject({ insufficientBalance: true });
  });

  it("sense saldo, qualsevol import el supera", () => {
    expect(checkDistributionAmount("0,01", 0)).toMatchObject({ error: DISTRIBUTION_ERRORS.insufficient_balance });
  });
});

describe("newIdempotencyKey", () => {
  it("genera un UUID v4 diferent cada vegada", () => {
    const first = newIdempotencyKey();
    const second = newIdempotencyKey();

    expect(first).toMatch(UUID_V4);
    expect(second).toMatch(UUID_V4);
    expect(first).not.toBe(second);
  });

  it("fora d'un context segur (sense randomUUID) també genera un UUID v4", () => {
    const getRandomValues = crypto.getRandomValues.bind(crypto);
    vi.stubGlobal("crypto", { getRandomValues });

    const keys = Array.from({ length: 20 }, () => newIdempotencyKey());

    for (const key of keys) expect(key).toMatch(UUID_V4);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
