import {
  blankField,
  editField,
  medicationKeys,
  type Medication,
  type Note,
  type Visit,
} from "./index";

/**
 * Carrying information forward from earlier visits. Nothing is copied
 * automatically: the doctor chooses, and carried values count as the
 * doctor's own entries, still to be confirmed.
 */

/** Approved visits that are current (not replaced by an amendment), newest first. */
export function currentVisits(visits: Visit[], excludeVisitId?: string) {
  return visits
    .filter(
      (v) =>
        v.id !== excludeVisitId &&
        !visits.some((x) => x.amendsVisitId === v.id),
    )
    .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt));
}

export type CarryField = "pastHistory" | "allergies";
export const carryFields: CarryField[] = ["pastHistory", "allergies"];

/** The latest recorded value of a field, with the visit it came from. */
export function lastRecorded(visits: Visit[], field: CarryField) {
  const v = visits.find((x) => x.fields[field].value?.trim());
  return v ? { value: v.fields[field].value!, visit: v } : null;
}

/** Medicines prescribed at a visit, as patient-reported entries for today. */
export function carriedMedications(
  visit: Visit,
  now = Date.now(),
): Medication[] {
  return visit.medications
    .filter((m) => m.category === "doctor-prescribed" && m.name.value)
    .map((m, i) => ({
      id: `carried-${visit.id}-${i}-${now}`,
      category: "historical",
      confirmed: false,
      ...(Object.fromEntries(
        medicationKeys.map((k) => [
          k,
          m[k].value ? editField(blankField(k), m[k].value!) : blankField(k),
        ]),
      ) as Pick<Medication, (typeof medicationKeys)[number]>),
    }));
}

/** Sets a field from an earlier visit as a doctor entry. */
export function carryField(
  fields: Note["fields"],
  field: CarryField,
  value: string,
): Note["fields"] {
  return { ...fields, [field]: editField(fields[field], value) };
}
