import { describe, expect, it } from "vitest";
import { diffState } from "../apps/server/src/repository";
import { seedState } from "../packages/contracts/src/fixtures";

describe("normalised storage change sets", () => {
  it("sends only the rows a transaction changed", () => {
    const before = seedState(),
      after = structuredClone(before);
    after.patients[1].concern = "Updated concern";
    after.patients.push({ ...after.patients[0], id: "pt-new" });
    const changes = diffState(before, after);
    expect(changes.patients.map((p) => p.id)).toEqual([
      before.patients[1].id,
      "pt-new",
    ]);
    expect(changes.drafts).toEqual([]);
    expect(changes.visits).toEqual([]);
  });
  it("refuses to delete records or alter an approved visit", () => {
    const before = seedState();
    const removed = structuredClone(before);
    removed.patients.pop();
    expect(() => diffState(before, removed)).toThrow("deleted");
    const altered = structuredClone(before);
    altered.visits[0].fields.complaint.value = "Rewritten";
    expect(() => diffState(before, altered)).toThrow("immutable");
  });
});
