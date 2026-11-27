import { describe, expect, it } from "vitest";
import {
  resamplePcm,
  canApprove,
  editField,
} from "../packages/contracts/src/index";

describe("audio and review invariants", () => {
  it("produces 16kHz PCM without clipping", () => {
    const pcm = resamplePcm(new Float32Array(4800).fill(2), 48000);
    expect(pcm.length).toBe(1600);
    expect(pcm[0]).toBe(32767);
  });
  it("rejects invalid audio rates", () => {
    expect(() => resamplePcm(new Float32Array(3), 0)).toThrow();
  });
  it("resets review when a confirmed value is changed", () => {
    const changed = editField(
      {
        id: "followUp",
        value: "Monday",
        evidence: [],
        origin: "doctor",
        review: "confirmed",
        flags: [],
      },
      "Friday",
    );
    expect(changed.review).toBe("pending");
    expect(changed.value).toBe("Friday");
  });
  it("blocks submission of an unconfirmed medication even if the note was reviewed", () => {
    expect(
      canApprove({
        reviewComplete: true,
        unknownsAcknowledged: true,
        fields: {},
        medications: [{ confirmed: false }],
        captureGaps: [],
        gapsAcknowledged: true,
      }),
    ).toBe(false);
  });
  it("blocks a confirmed medication with unresolved field warnings", () => {
    expect(
      canApprove({
        reviewComplete: true,
        unknownsAcknowledged: true,
        fields: {},
        medications: [
          {
            confirmed: true,
            dose: {
              id: "dose",
              value: null,
              origin: "ai",
              review: "pending",
              flags: ["Unclear dose"],
              evidence: [],
            },
          },
        ],
        captureGaps: [],
        gapsAcknowledged: false,
      }),
    ).toBe(false);
  });
});
