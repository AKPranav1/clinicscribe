import { expect, it } from "vitest";
import { blankField, closeReviewReasons } from "@clinicscribe/contracts";

const field = (extra: object) => ({
  ...blankField("assessment"),
  value: "Viral fever",
  origin: "ai" as const,
  evidence: [{ segmentId: "s1", quote: "looks like viral fever" }],
  ...extra,
});

it("names concrete reasons to look closer", () => {
  expect(
    closeReviewReasons(field({ flags: ["Verify doctor attribution"] }), [
      { id: "s1", speakerSource: "suggested", originalText: "old" },
    ]),
  ).toEqual(["flagged", "speaker suggested by AI", "source text was edited"]);
  expect(closeReviewReasons(field({ evidence: [] }), [])).toEqual([
    "no source quote",
  ]);
});

it("says nothing once a field is confirmed or entered by the doctor", () => {
  const transcript = [{ id: "s1", speakerSource: "suggested" as const }];
  expect(
    closeReviewReasons(field({ review: "confirmed" }), transcript),
  ).toEqual([]);
  expect(closeReviewReasons(field({ origin: "doctor" }), transcript)).toEqual(
    [],
  );
  expect(closeReviewReasons(field({}), [{ id: "s1" }])).toEqual([]);
});
