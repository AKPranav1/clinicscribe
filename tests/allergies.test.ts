import { describe, expect, it } from "vitest";
import {
  allergyWarnings,
  describeAllergyWarning,
} from "@clinicscribe/contracts";

const med = (id: string, value: string | null) => ({ id, name: { value } });

describe("allergy checks", () => {
  it("warns for the same medicine, the same class and known cross-reactions", () => {
    const warnings = allergyWarnings(
      ["Penicillin causes a rash"],
      [
        med("a", "Penicillin V"),
        med("b", "Amoxicillin"),
        med("c", "Augmentin 625"),
        med("d", "Cefixime"),
        med("e", "Paracetamol"),
      ],
    );
    expect(warnings.map((w) => [w.medicationId, w.kind])).toEqual([
      ["a", "same-medicine"],
      ["b", "same-class"],
      ["c", "same-class"],
      ["d", "cross-reaction"],
    ]);
    expect(describeAllergyWarning(warnings[1])).toContain("is a penicillin");
  });
  it("recognises brand names and earlier visits' allergies", () => {
    const warnings = allergyWarnings(
      ["No known drug allergies", "Allergic to ibuprofen (Brufen)"],
      [med("x", "Combiflam"), med("y", "Dolo 650")],
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      medicationId: "x",
      kind: "same-class",
      drugClass: "NSAID",
    });
  });
  it("stays quiet without a recorded drug allergy", () => {
    expect(
      allergyWarnings(
        ["No known allergies", "Dust and pollen"],
        [med("a", "Amoxicillin"), med("b", null)],
      ),
    ).toEqual([]);
  });
});
