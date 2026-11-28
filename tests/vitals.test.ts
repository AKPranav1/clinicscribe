import { expect, it } from "vitest";
import {
  emptyNote,
  upgradeState,
  vitalsWarnings,
  type ClinicState,
} from "@clinicscribe/contracts";

it("accepts plausible vitals", () => {
  expect(
    vitalsWarnings(
      "BP 130/80, pulse 88, temp 99.1 F, SpO2 98%, RR 18, weight 62 kg",
    ),
  ).toEqual([]);
  expect(vitalsWarnings("Temperature 37.8 C")).toEqual([]);
  expect(vitalsWarnings(null)).toEqual([]);
});

it("flags numbers that were probably misheard", () => {
  const w = vitalsWarnings("BP 1300/80, pulse 8, temp 991, SpO2 198");
  expect(w.join(" ")).toMatch(/Systolic BP 1300/);
  expect(w.join(" ")).toMatch(/Pulse 8 /);
  expect(w.join(" ")).toMatch(/Temperature 991/);
  expect(w.join(" ")).toMatch(/SpO2 198/);
});

it("adds fields missing from records saved before they existed", () => {
  const note = emptyNote();
  const older = Object.fromEntries(
    Object.entries(note.fields).filter(([k]) => k !== "vitals"),
  );
  const state = {
    version: 1,
    patients: [],
    drafts: [{ ...note, fields: older }],
    visits: [],
  } as unknown as ClinicState;
  expect(upgradeState(state).drafts[0].fields.vitals).toMatchObject({
    id: "vitals",
    value: null,
  });
});
