import { describe, expect, it } from "vitest";
import {
  languageSchema,
  validateEvidence,
  emptyNote,
  mergeTranscript,
  assignSpeakers,
  isRawCapture,
  editSegmentText,
  SOURCE_EDITED_FLAG,
  type TranscriptSegment,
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
  it("keeps the recognised text and flags values whose quote was edited away", () => {
    const note = emptyNote();
    note.fields.complaint = {
      ...note.fields.complaint,
      value: "Headache",
      origin: "ai",
      review: "confirmed",
      evidence: [{ segmentId: "s1", quote: "headache for days" }],
    };
    const draft = {
      ...note,
      reviewComplete: true,
      transcript: <TranscriptSegment[]>[
        {
          id: "s1",
          sequence: 0,
          startMs: 0,
          endMs: 0,
          text: "I have had a headache for days",
          languageCode: "en-IN",
          speakerId: null,
          speakerRole: "patient" as const,
          final: true,
        },
      ],
    };
    const once = editSegmentText(
      draft,
      "s1",
      "I have had a toothache for days",
    );
    const twice = editSegmentText(
      once,
      "s1",
      "I have had a toothache for a week",
    );
    expect(twice.transcript[0].originalText).toBe(
      "I have had a headache for days",
    );
    expect(once.fields.complaint.flags).toContain(SOURCE_EDITED_FLAG);
    expect(once.fields.complaint.review).toBe("pending");
    expect(once.reviewComplete).toBe(false);
  });
});

describe("hands-free speaker labels", () => {
  const seg = (
    id: string,
    speakerRole: TranscriptSegment["speakerRole"],
    speakerSource?: "suggested" | "confirmed",
  ): TranscriptSegment => ({
    id,
    sequence: 0,
    startMs: 0,
    endMs: 0,
    text: "text",
    languageCode: "en-IN",
    speakerId: null,
    speakerRole,
    final: true,
    speakerSource,
  });
  it("confirms suggested speakers without changing their roles", () => {
    const out = assignSpeakers(
      [seg("a", "doctor", "suggested"), seg("b", "unknown")],
      "confirm-suggested",
    );
    expect(out.map((s) => [s.speakerRole, s.speakerSource])).toEqual([
      ["doctor", "confirmed"],
      ["unknown", undefined],
    ]);
  });
  it("recognises hands-free text that has not been split yet", () => {
    const transcript = [seg("raw-d1", "unknown")];
    expect(isRawCapture({ sourceMode: "conversation", transcript })).toBe(true);
    expect(isRawCapture({ sourceMode: "manual", transcript })).toBe(false);
    expect(
      isRawCapture({
        sourceMode: "conversation",
        transcript: [seg("d1-t0", "doctor")],
      }),
    ).toBe(false);
  });
});
