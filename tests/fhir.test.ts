import { expect, it } from "vitest";
import { stableUuid, visitToFhir } from "../apps/server/src/fhir";
import { seedState } from "../packages/contracts/src/fixtures";
import {
  blankField,
  medicationKeys,
  type Medication,
  type Visit,
} from "@clinicscribe/contracts";

const state = seedState();
const patient = state.patients.find((p) => p.id === "pt-meera")!;
const base = state.visits.find((v) => v.id === "visit-demo-1")!;
const med = (category: Medication["category"], name: string) =>
  ({
    id: `m-${name}`,
    category,
    confirmed: true,
    ...Object.fromEntries(medicationKeys.map((k) => [k, blankField(k)])),
    name: { ...blankField("name"), value: name },
    dose: { ...blankField("dose"), value: "500 mg" },
  }) as Medication;
const visit: Visit = {
  ...base,
  fields: {
    ...base.fields,
    allergies: { ...base.fields.allergies, value: "Penicillin <rash>" },
  },
  medications: [
    med("doctor-prescribed", "Azithromycin"),
    med("historical", "Crocin"),
  ],
};

it("builds a FHIR document bundle whose references all resolve", () => {
  const bundle = visitToFhir(visit, patient);
  expect(bundle).toMatchObject({ resourceType: "Bundle", type: "document" });
  const types = bundle.entry.map((e) => e.resource.resourceType);
  expect(types[0]).toBe("Composition");
  expect(types).toEqual(
    expect.arrayContaining([
      "Patient",
      "Encounter",
      "AllergyIntolerance",
      "MedicationRequest",
      "MedicationStatement",
    ]),
  );
  const urls = new Set(bundle.entry.map((e) => e.fullUrl));
  const refs = JSON.stringify(bundle).match(/"reference":"([^"]+)"/g) ?? [];
  expect(refs.length).toBeGreaterThan(3);
  for (const r of refs) expect(urls.has(r.slice(13, -1))).toBe(true);
  for (const u of urls)
    expect(u).toMatch(
      /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  expect(JSON.stringify(bundle)).toContain("Penicillin &lt;rash&gt;");
});

it("derives the same UUID for the same name", () => {
  expect(stableUuid("a")).toBe(stableUuid("a"));
  expect(stableUuid("a")).not.toBe(stableUuid("b"));
});
