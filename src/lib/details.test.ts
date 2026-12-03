import { describe, expect, it } from "vitest";
import { cleanDetails, toggleDetail } from "./details";

describe("cleanDetails", () => {
  it("keeps known fields, cleans values and drops duplicates ignoring case", () => {
    expect(
      cleanDetails({
        location: ["  Office ", "office", "Home"],
        people: ["Amy", "  ", "amy", "Bob"],
        mode: ["Remote"],
      })
    ).toEqual({ location: ["Office", "Home"], people: ["Amy", "Bob"], mode: ["Remote"] });
  });

  it("drops unknown keys, non-string values and empty fields", () => {
    expect(
      cleanDetails({
        location: [],
        client: [1, null, "Acme"],
        app: "not a list",
        planet: ["Mars"],
      })
    ).toEqual({ client: ["Acme"] });
  });

  it("returns undefined when nothing is left", () => {
    expect(cleanDetails({})).toBeUndefined();
    expect(cleanDetails(null)).toBeUndefined();
    expect(cleanDetails("x")).toBeUndefined();
    expect(cleanDetails([["location", ["x"]]])).toBeUndefined();
    expect(cleanDetails({ people: ["  "] })).toBeUndefined();
  });
});

describe("toggleDetail", () => {
  it("adds a value, and removes it again ignoring case", () => {
    const one = toggleDetail({}, "people", "Amy");
    expect(one).toEqual({ people: ["Amy"] });
    const two = toggleDetail(one, "people", "Bob");
    expect(two).toEqual({ people: ["Amy", "Bob"] });
    expect(toggleDetail(two, "people", "amy")).toEqual({ people: ["Bob"] });
  });

  it("drops the field when its last value is removed", () => {
    expect(toggleDetail({ client: ["Acme"], mode: ["Remote"] }, "client", "Acme")).toEqual({
      mode: ["Remote"],
    });
  });
});
