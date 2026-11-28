import {
  fieldKeys,
  medicationKeys,
  validateEvidence,
  type FieldKey,
  type Note,
  type TranscriptSegment,
} from "@clinicscribe/contracts";

/**
 * One synthetic consultation with the facts a correct note must contain.
 * A field expectation is `null` (must stay empty: nothing was said), or a
 * list of keywords that must all appear in the value (case-insensitive).
 * Fields left out are not scored.
 */
export type EvalCase = {
  id: string;
  description: string;
  language: string;
  noteLanguage: string;
  /** Use a prepared sample conversation instead of `segments`. */
  fixture?: string;
  segments?: Pick<TranscriptSegment, "speakerRole" | "text">[];
  expected: {
    fields: Partial<Record<FieldKey, string[] | null>>;
    medications?: {
      name: string;
      category: "historical" | "doctor-prescribed" | "unclear";
      /** Keywords for the dose, or null if no dose was stated. */
      dose?: string[] | null;
    }[];
  };
};

export type CaseScore = {
  id: string;
  fieldsChecked: number;
  fieldsCorrect: number;
  /** Values filled although the conversation never established them. */
  invented: FieldKey[];
  /** Expected facts missing or wrong. */
  missed: FieldKey[];
  medicationsExpected: number;
  medicationsFound: number;
  medicationCategoryCorrect: number;
  medicationDoseCorrect: number;
  medicationDoseChecked: number;
  /** Medications in the note that the case did not expect. */
  extraMedications: string[];
  /** Filled values whose evidence does not match the transcript. */
  unsupported: number;
  flags: number;
};

const numberWords = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];
/** "Seven days" and "7 days" match each other. */
export const normaliseNumbers = (text: string) =>
  text
    .toLowerCase()
    .replace(new RegExp(`\\b(${numberWords.join("|")})\\b`, "g"), (w) =>
      String(numberWords.indexOf(w)),
    );
const includesAll = (value: string, keywords: string[]) =>
  keywords.every((k) => normaliseNumbers(value).includes(normaliseNumbers(k)));

export function toSegments(c: EvalCase): TranscriptSegment[] {
  return (c.segments ?? []).map((s, i) => ({
    id: `${c.id}-${i}`,
    sequence: i,
    startMs: i * 5000,
    endMs: (i + 1) * 5000,
    text: s.text,
    languageCode: c.language,
    speakerId: null,
    speakerRole: s.speakerRole,
    final: true,
  }));
}

export function scoreCase(
  c: EvalCase,
  note: Note,
  segments: TranscriptSegment[],
): CaseScore {
  const score: CaseScore = {
    id: c.id,
    fieldsChecked: 0,
    fieldsCorrect: 0,
    invented: [],
    missed: [],
    medicationsExpected: c.expected.medications?.length ?? 0,
    medicationsFound: 0,
    medicationCategoryCorrect: 0,
    medicationDoseCorrect: 0,
    medicationDoseChecked: 0,
    extraMedications: [],
    unsupported: 0,
    flags: 0,
  };
  for (const key of fieldKeys) {
    if (!(key in c.expected.fields)) continue;
    const expected = c.expected.fields[key],
      value = note.fields[key].value;
    score.fieldsChecked++;
    if (expected === null) {
      if (value === null || !value.trim()) score.fieldsCorrect++;
      else score.invented.push(key);
    } else if (value && includesAll(value, expected!)) score.fieldsCorrect++;
    else score.missed.push(key);
  }
  const matched = new Set<string>();
  for (const want of c.expected.medications ?? []) {
    const got = note.medications.find(
      (m) =>
        !matched.has(m.id) &&
        m.name.value?.toLowerCase().includes(want.name.toLowerCase()),
    );
    if (!got) continue;
    matched.add(got.id);
    score.medicationsFound++;
    if (got.category === want.category) score.medicationCategoryCorrect++;
    if (want.dose !== undefined) {
      score.medicationDoseChecked++;
      const dose = got.dose.value;
      if (
        want.dose === null
          ? dose === null
          : dose !== null && includesAll(dose, want.dose)
      )
        score.medicationDoseCorrect++;
    }
  }
  score.extraMedications = note.medications
    .filter((m) => !matched.has(m.id))
    .map((m) => m.name.value ?? "(unnamed)");
  for (const f of [
    ...Object.values(note.fields),
    ...note.medications.flatMap((m) => medicationKeys.map((k) => m[k])),
  ]) {
    score.flags += f.flags.length;
    if (
      f.value !== null &&
      (!f.evidence.length || !validateEvidence(f.evidence, segments))
    )
      score.unsupported++;
  }
  return score;
}

/** Ratios are null when nothing was available to measure. */
export type Summary = {
  cases: number;
  failed: number;
  fieldAccuracy: number | null;
  inventedValues: number;
  medicationRecall: number | null;
  medicationCategoryAccuracy: number | null;
  medicationDoseAccuracy: number | null;
  extraMedications: number;
  unsupportedValues: number;
};

export function summarise(scores: CaseScore[], failed: number): Summary {
  const sum = (f: (s: CaseScore) => number) =>
    scores.reduce((n, s) => n + f(s), 0);
  const ratio = (a: number, b: number) => (b ? a / b : null);
  return {
    cases: scores.length + failed,
    failed,
    fieldAccuracy: ratio(
      sum((s) => s.fieldsCorrect),
      sum((s) => s.fieldsChecked),
    ),
    inventedValues: sum((s) => s.invented.length),
    medicationRecall: ratio(
      sum((s) => s.medicationsFound),
      sum((s) => s.medicationsExpected),
    ),
    medicationCategoryAccuracy: ratio(
      sum((s) => s.medicationCategoryCorrect),
      sum((s) => s.medicationsFound),
    ),
    medicationDoseAccuracy: ratio(
      sum((s) => s.medicationDoseCorrect),
      sum((s) => s.medicationDoseChecked),
    ),
    extraMedications: sum((s) => s.extraMedications.length),
    unsupportedValues: sum((s) => s.unsupported),
  };
}
