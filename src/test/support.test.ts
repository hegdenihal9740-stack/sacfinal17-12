import { describe, expect, it } from "vitest";
import { normalizeSupportPhone } from "@/lib/support";

describe("support phone numbers", () => {
  it("keeps only the first ten digits", () => {
    expect(normalizeSupportPhone("805-002-4740 ext 123")).toBe("8050024740");
  });

  it("accepts an empty value while the user is typing", () => {
    expect(normalizeSupportPhone("")).toBe("");
  });
});
