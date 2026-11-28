import { describe, expect, it } from "vitest";
import { extractFixture } from "../apps/server/src/providers/extraction";
import {
  scoreCase,
  summarise,
  type EvalCase,
} from "../apps/server/src/eval/score";
import { sampleSegments } from "../packages/contracts/src/fixtures";

const sample: EvalCase = {
  id: "sample",
  description: "",
  language: "en-IN",
  noteLanguage: "en-IN",
  fixture: "en-IN",
  expected: {
    fields: { complaint: ["headache"], allergies: null },
    medications: [{ name: "paracetamol", category: "historical", dose: null }],
  },
};

describe("evaluation scoring", () => {
  it("scores a correct note as fully correct", () => {
    const segments = sampleSegments("en-IN");
    const s = scoreCase(sample, extractFixture(segments), segments);
    expect(s.fieldsCorrect).toBe(2);
    expect(s.medicationCategoryCorrect).toBe(1);
    expect(s.medicationDoseCorrect).toBe(1);
    expect(s.unsupported).toBe(0);
  });
  it("counts invented values, wrong context and unexpected medications", () => {
    const segments = sampleSegments("en-IN");
    const note = extractFixture(segments);
    note.fields.allergies.value = "No known allergies";
    note.medications[0].category = "doctor-prescribed";
    note.medications.push({
      ...structuredClone(note.medications[0]),
      id: "extra",
      name: { ...note.medications[0].name, value: "ibuprofen" },
    });
    const s = scoreCase(sample, note, segments);
    expect(s.invented).toEqual(["allergies"]);
    expect(s.medicationCategoryCorrect).toBe(0);
    expect(s.extraMedications).toEqual(["ibuprofen"]);
    expect(s.unsupported).toBe(1); // the invented allergy has no evidence
    const summary = summarise([s], 1);
    expect(summary.cases).toBe(2);
    expect(summary.fieldAccuracy).toBe(0.5);
  });
  it("reports nothing measured instead of a perfect score when every case fails", () => {
    const summary = summarise([], 3);
    expect(summary.fieldAccuracy).toBe(null);
    expect(summary.medicationRecall).toBe(null);
  });
});

it("treats number words and digits as the same when scoring", async () => {
  const { normaliseNumbers } = await import("../apps/server/src/eval/score");
  expect(normaliseNumbers("Review in Seven days")).toBe("review in 7 days");
  expect(normaliseNumbers("someone")).toBe("someone");
});
