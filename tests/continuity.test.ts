import { expect, it } from "vitest";
import {
  blankField,
  carriedMedications,
  carryField,
  currentVisits,
  emptyNote,
  lastRecorded,
  medicationKeys,
  type Medication,
  type Visit,
} from "@clinicscribe/contracts";

const visit = (
  id: string,
  approvedAt: string,
  allergies: string | null,
  extra: Partial<Visit> = {},
) => {
  const note = emptyNote();
  note.fields.allergies.value = allergies;
  return { ...note, id, approvedAt, ...extra } as Visit;
};
const prescribed = (name: string, category: Medication["category"]) =>
  ({
    id: name,
    category,
    confirmed: true,
    ...Object.fromEntries(medicationKeys.map((k) => [k, blankField(k)])),
    name: { ...blankField("name"), value: name, origin: "ai" },
    dose: { ...blankField("dose"), value: "500", origin: "ai" },
  }) as Medication;

it("uses the newest current visit and skips amended originals", () => {
  const visits = [
    visit("old", "2026-10-01", "Sulfa"),
    visit("orig", "2026-11-01", "Penicillin"),
    visit("amend", "2026-11-02", null, { amendsVisitId: "orig" }),
  ];
  const current = currentVisits(visits);
  expect(current.map((v) => v.id)).toEqual(["amend", "old"]);
  expect(lastRecorded(current, "allergies")?.value).toBe("Sulfa");
});

it("carries values as doctor entries awaiting confirmation", () => {
  const fields = carryField(emptyNote().fields, "allergies", "Penicillin");
  expect(fields.allergies).toMatchObject({
    value: "Penicillin",
    origin: "doctor",
    review: "pending",
  });
});

it("carries only prescribed medicines, as unconfirmed patient-reported entries", () => {
  const v = visit("v", "2026-11-01", null, {
    medications: [
      prescribed("Metformin", "doctor-prescribed"),
      prescribed("Crocin", "historical"),
    ],
  });
  const meds = carriedMedications(v, 1);
  expect(meds).toHaveLength(1);
  expect(meds[0]).toMatchObject({ category: "historical", confirmed: false });
  expect(meds[0].name).toMatchObject({ value: "Metformin", origin: "doctor" });
  expect(meds[0].dose.value).toBe("500");
  expect(meds[0].route.value).toBeNull();
});
