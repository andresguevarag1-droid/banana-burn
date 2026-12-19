import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STRIPE_JS_SRC } from "./stripe-warmup";

describe("stripe-warmup", () => {
  it("calienta el mismo stripe.js que pide @stripe/stripe-js (si no, se bajaría dos veces)", () => {
    const lib = readFileSync("node_modules/@stripe/stripe-js/dist/index.js", "utf8");
    const train = /RELEASE_TRAIN = '([a-z]+)'/.exec(lib)?.[1];
    expect(STRIPE_JS_SRC).toBe(`https://js.stripe.com/${train}/stripe.js`);
  });
});
