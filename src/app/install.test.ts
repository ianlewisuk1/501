import { describe, expect, it } from "vitest";
import { browserHref } from "./install";

describe("browserHref", () => {
  const url = "https://scorer.raleighdarts.com";
  it("hands an iPhone or iPad link to Safari", () => {
    expect(browserHref("iphone", url)).toBe("x-safari-https://scorer.raleighdarts.com");
    expect(browserHref("ipad", url)).toBe("x-safari-https://scorer.raleighdarts.com");
  });
  it("hands an Android link to the browser, with the plain address to fall back on", () => {
    expect(browserHref("android", url)).toBe(
      "intent://scorer.raleighdarts.com#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=https%3A%2F%2Fscorer.raleighdarts.com;end",
    );
  });
  it("leaves computers alone", () => expect(browserHref("other", url)).toBeNull());
});
