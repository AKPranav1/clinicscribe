import type { SuggestedField, TranscriptSegment } from "./index";

/**
 * Why a generated value deserves a closer look than the rest. Concrete
 * reasons, not a model's self-reported confidence. Empty means nothing
 * stands out; the doctor still reviews everything.
 */
export function closeReviewReasons(
  f: SuggestedField,
  transcript: Pick<
    TranscriptSegment,
    "id" | "speakerSource" | "originalText"
  >[],
): string[] {
  if (f.origin === "doctor" || f.review === "confirmed") return [];
  const sources = f.evidence
    .map((e) => transcript.find((s) => s.id === e.segmentId))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  const reasons: string[] = [];
  if (f.flags.length) reasons.push("flagged");
  if (sources.some((s) => s.speakerSource === "suggested"))
    reasons.push("speaker suggested by AI");
  if (sources.some((s) => s.originalText !== undefined))
    reasons.push("source text was edited");
  if (f.value && !f.evidence.length) reasons.push("no source quote");
  return reasons;
}
