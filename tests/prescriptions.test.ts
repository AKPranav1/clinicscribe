import { describe, expect, it } from "vitest";
import { readDuration, readFrequency } from "@clinicscribe/contracts";

describe("prescription notation", () => {
  it.each([
    ["three times a day", "TDS", "1-1-1"],
    ["din mein do baar", "BD", "1-0-1"],
    ["दिन में एक बार", "OD", "1-0-0"],
    ["once daily", "OD", "1-0-0"],
    ["raat ko", "HS", "0-0-1"],
    ["SOS for pain", "SOS", null],
    ["1-0-1", "BD", "1-0-1"],
    ["0 - 0 - 1", "OD", "0-0-1"],
  ])("reads %s", (text, code, pattern) => {
    expect(readFrequency(text)).toMatchObject({ code, pattern });
  });
  it("leaves unrecognised frequencies alone", () => {
    expect(readFrequency("after the scan")).toBeNull();
    expect(readFrequency(null)).toBeNull();
  });
  it.each([
    ["teen din tak", "3 days"],
    ["for five days", "5 days"],
    ["2 weeks", "2 weeks"],
    ["दस दिन", "10 days"],
    ["ek mahina", "1 month"],
  ])("reads duration %s", (text, out) => {
    expect(readDuration(text)).toBe(out);
  });
  it("returns null for durations it cannot read", () => {
    expect(readDuration("until better")).toBeNull();
  });
});
