import { describe, expect, it } from "vitest";
import { amountFor, formatShares, roundShares, sharesFor } from "../fillSize";

describe("sharesFor", () => {
  it("turns a dollar amount into fractional shares at the price, to 6 decimals", () => {
    expect(sharesFor("amount", "500", "187.76")).toBe(2.662974);
    expect(sharesFor("amount", "2253.12", "187.76")).toBe(12);
  });

  it("takes a share count as typed", () => {
    expect(sharesFor("shares", "12", "")).toBe(12);
    expect(sharesFor("shares", "2.5", "100")).toBe(2.5);
  });

  it("is null until it can be worked out", () => {
    expect(sharesFor("amount", "", "100")).toBeNull();
    expect(sharesFor("amount", "500", "")).toBeNull();
    expect(sharesFor("amount", "0", "100")).toBeNull();
    expect(sharesFor("shares", "-3", "100")).toBeNull();
  });

  it("sells exactly the whole holding when the amount matches it to the cent", () => {
    const held = 0.30000000000000004;
    expect(sharesFor("amount", "30", "100", held)).toBe(held);
    expect(sharesFor("shares", "0.3", "100", held)).toBe(held);
    expect(sharesFor("amount", "29.99", "100", held)).toBe(0.2999);
  });
});

describe("amountFor and formatting", () => {
  it("prices shares to the cent", () => {
    expect(amountFor(2.662974, "187.76")).toBe(500);
    expect(amountFor(12, "")).toBeNull();
  });

  it("rounds and prints shares without trailing zeros", () => {
    expect(roundShares(1 / 3)).toBe(0.333333);
    expect(formatShares(12)).toBe("12");
    expect(formatShares(0.1 + 0.2)).toBe("0.3");
  });
});
