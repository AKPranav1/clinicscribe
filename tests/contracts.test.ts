import { describe, expect, it } from "vitest";
import {
  languageSchema,
  validateEvidence,
  emptyNote,
  mergeTranscript,
  assignSpeakers,
} from "../packages/contracts/src/index";

describe("clinical data boundaries", () => {
  it("rejects unsupported language codes instead of silently choosing English", () => {
    expect(languageSchema.safeParse("xx-IN").success).toBe(false);
    expect(languageSchema.safeParse("ta-IN").success).toBe(true);
  });
  it("keeps missing clinical information unknown", () => {
    expect(emptyNote().fields.allergies.value).toBe(null);
    expect(emptyNote().fields.assessment.value).toBe(null);
  });
  it("rejects invented source quotes", () => {
    expect(
      validateEvidence(
        [{ segmentId: "s1", quote: "No allergies" }],
        [{ id: "s1", text: "Allergies were not discussed." }],
      ),
    ).toBe(false);
    expect(
      validateEvidence(
        [{ segmentId: "s1", quote: "not discussed" }],
        [{ id: "s1", text: "Allergies were not discussed." }],
      ),
    ).toBe(true);
  });
  it("rejects trivially short quotes that would match almost anything", () => {
    const segments = [
      { id: "s1", text: "The patient took the tablet." },
      { id: "s2", text: "No." },
    ];
    expect(
      validateEvidence([{ segmentId: "s1", quote: "the" }], segments),
    ).toBe(false);
    expect(
      validateEvidence([{ segmentId: "s1", quote: "the tablet" }], segments),
    ).toBe(true);
    expect(
      validateEvidence([{ segmentId: "s2", quote: "No." }], segments),
    ).toBe(true);
    expect(validateEvidence([{ segmentId: "s2", quote: "No" }], segments)).toBe(
      false,
    );
  });
  it("replaces a partial transcript with its final text without duplicating it", () => {
    const partial = {
      id: "s1",
      sequence: 1,
      text: "head",
      final: false,
      startMs: 0,
      endMs: 100,
      languageCode: "en-IN",
      speakerId: null,
      speakerRole: "unknown" as const,
    };
    const result = mergeTranscript([partial], {
      ...partial,
      text: "headache for three days",
      final: true,
    });
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("headache for three days");
    expect(mergeTranscript(result, partial)[0].final).toBe(true);
  });
  it("labels speakers in bulk, skipping partial segments", () => {
    const seg = (id: string, final = true) => ({
      id,
      sequence: 0,
      text: id,
      final,
      startMs: 0,
      endMs: 0,
      languageCode: "en-IN",
      speakerId: null,
      speakerRole: "unknown" as const,
    });
    const t = [seg("a"), seg("b"), seg("c", false), seg("d")];
    expect(
      assignSpeakers(t, "alternate-patient-first").map((s) => s.speakerRole),
    ).toEqual(["patient", "doctor", "unknown", "patient"]);
    const mixed = [{ ...seg("a"), speakerRole: "doctor" as const }, seg("b")];
    expect(
      assignSpeakers(mixed, "unknown-to-patient").map((s) => s.speakerRole),
    ).toEqual(["doctor", "patient"]);
  });
});
