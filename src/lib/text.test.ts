import { describe, expect, it } from "vitest";
import { cleanLabel, includesText, normKey, sameText } from "./text";

describe("cleanLabel", () => {
  it("trims and collapses whitespace but keeps case", () => {
    expect(cleanLabel("  Write \t  Docs\n")).toBe("Write Docs");
    expect(cleanLabel("   ")).toBe("");
  });
});

describe("normKey", () => {
  it("trims, collapses whitespace and lowercases", () => {
    expect(normKey("  Write   Docs ")).toBe("write docs");
  });

  it("treats null and undefined as empty", () => {
    expect(normKey(null)).toBe("");
    expect(normKey(undefined)).toBe("");
  });
});

describe("sameText / includesText", () => {
  it("compare ignoring case only", () => {
    expect(sameText("Bug", "bUG")).toBe(true);
    expect(sameText("Bug", " bug")).toBe(false);
    expect(includesText(["Ops", "Bug"], "bug")).toBe(true);
    expect(includesText(["Ops"], "bug")).toBe(false);
  });
});
