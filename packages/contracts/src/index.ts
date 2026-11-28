import { z } from "zod";

export const languages = [
  ["auto", "Detect automatically", "Auto"],
  ["en-IN", "English", "English"],
  ["hi-IN", "Hindi", "हिन्दी"],
  ["bn-IN", "Bengali", "বাংলা"],
  ["te-IN", "Telugu", "తెలుగు"],
  ["mr-IN", "Marathi", "मराठी"],
  ["ta-IN", "Tamil", "தமிழ்"],
  ["ur-IN", "Urdu", "اردو"],
  ["gu-IN", "Gujarati", "ગુજરાતી"],
  ["kn-IN", "Kannada", "ಕನ್ನಡ"],
  ["ml-IN", "Malayalam", "മലയാളം"],
  ["or-IN", "Odia", "ଓଡ଼ିଆ"],
  ["pa-IN", "Punjabi", "ਪੰਜਾਬੀ"],
  ["as-IN", "Assamese", "অসমীয়া"],
  ["ne-IN", "Nepali", "नेपाली"],
  ["kok-IN", "Konkani", "कोंकणी"],
  ["ks-IN", "Kashmiri", "کٲشُر"],
  ["sd-IN", "Sindhi", "سنڌي"],
  ["sa-IN", "Sanskrit", "संस्कृतम्"],
  ["sat-IN", "Santali", "ᱥᱟᱱᱛᱟᱲᱤ"],
  ["mni-IN", "Manipuri", "মৈতৈলোন্"],
  ["brx-IN", "Bodo", "बड़ो"],
  ["mai-IN", "Maithili", "मैथिली"],
  ["doi-IN", "Dogri", "डोगरी"],
] as const;
export const languageSchema = z
  .string()
  .refine((v) => languages.some((l) => l[0] === v), "Unsupported language");
export const fieldLabels = {
  complaint: "Main complaint",
  history: "Symptom history",
  pastHistory: "Relevant medical history",
  allergies: "Allergies",
  vitals: "Vitals",
  findings: "Examination findings",
  assessment: "Doctor’s assessment",
  tests: "Tests requested",
  followUp: "Follow-up instructions",
} as const;
export type FieldKey = keyof typeof fieldLabels;
export const fieldKeys = Object.keys(fieldLabels) as FieldKey[];
export const evidenceSchema = z
  .object({ segmentId: z.string().min(1), quote: z.string().min(1).max(10000) })
  .strict();
export const fieldSchema = z
  .object({
    id: z.string(),
    value: z.string().max(10000).nullable(),
    evidence: z.array(evidenceSchema).max(100),
    origin: z.enum(["ai", "doctor", "sample"]),
    review: z.enum(["pending", "confirmed"]),
    flags: z.array(z.string().max(300)).max(30),
  })
  .strict();
export type SuggestedField = z.infer<typeof fieldSchema>;
export type EvidenceRef = z.infer<typeof evidenceSchema>;
export const segmentSchema = z
  .object({
    id: z.string().min(1).max(100),
    sequence: z.number().int().nonnegative(),
    startMs: z.number().nonnegative(),
    endMs: z.number().nonnegative(),
    text: z.string().max(15000),
    languageCode: z.string(),
    speakerId: z.string().nullable(),
    speakerRole: z.enum(["doctor", "patient", "other", "unknown"]),
    final: z.boolean(),
    /**
     * "suggested" when software inferred the speaker from the words alone
     * (hands-free capture). Absent or "confirmed" once a person decided it.
     */
    speakerSource: z.enum(["suggested", "confirmed"]).optional(),
    /** Recognised text before the doctor's first edit (audit trail). */
    originalText: z.string().max(15000).optional(),
    editedAt: z.string().max(40).optional(),
  })
  .strict();
export type TranscriptSegment = z.infer<typeof segmentSchema>;
export const medicationSchema = z
  .object({
    id: z.string(),
    category: z.enum(["historical", "doctor-prescribed", "unclear"]),
    confirmed: z.boolean(),
    name: fieldSchema,
    dose: fieldSchema,
    unit: fieldSchema,
    route: fieldSchema,
    frequency: fieldSchema,
    duration: fieldSchema,
  })
  .strict();
export type Medication = z.infer<typeof medicationSchema>;
export const medicationKeys = [
  "name",
  "dose",
  "unit",
  "route",
  "frequency",
  "duration",
] as const;
export const noteSchema = z
  .object({
    fields: z
      .object({
        complaint: fieldSchema,
        history: fieldSchema,
        pastHistory: fieldSchema,
        allergies: fieldSchema,
        vitals: fieldSchema,
        findings: fieldSchema,
        assessment: fieldSchema,
        tests: fieldSchema,
        followUp: fieldSchema,
      })
      .strict(),
    medications: z.array(medicationSchema).max(40),
  })
  .strict();
export type Note = z.infer<typeof noteSchema>;
export const draftPatchSchema = z
  .object({
    fields: noteSchema.shape.fields.partial().optional(),
    medications: z.array(medicationSchema).max(40).optional(),
    transcript: z.array(segmentSchema).max(2000).optional(),
    captureGaps: z.array(z.string().max(300)).max(100).optional(),
    reviewComplete: z.boolean().optional(),
    unknownsAcknowledged: z.boolean().optional(),
    gapsAcknowledged: z.boolean().optional(),
    gapResolution: z.string().max(5000).optional(),
    /**
     * Items the doctor explicitly confirmed after their latest edit. Without
     * this, a changed value or transcript resets review to pending on save.
     */
    confirmations: z
      .object({
        fields: z
          .array(z.enum(fieldKeys as [FieldKey, ...FieldKey[]]))
          .max(fieldKeys.length)
          .optional(),
        medications: z.array(z.string().max(100)).max(40).optional(),
        reviewComplete: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type DraftPatch = z.infer<typeof draftPatchSchema>;
export type DoctorContext = {
  doctorId: string;
  clinicId: string;
  mode: "demo" | "clinic";
  token?: string;
};
export type Patient = {
  id: string;
  clinicId: string;
  name: string;
  age: number;
  sex: string;
  language: string;
  initials: string;
  lastVisit: string | null;
  concern: string;
};
export type Draft = Note & {
  id: string;
  patientId: string;
  clinicId: string;
  doctorId: string;
  revision: number;
  status: "draft" | "approved";
  sourceMode: "sample" | "live" | "manual" | "conversation" | "dictation";
  language: string;
  noteLanguage: string;
  consentId: string;
  consentAt: string;
  consentPolicy: string;
  transcript: TranscriptSegment[];
  captureGaps: string[];
  gapsAcknowledged: boolean;
  gapResolution?: string;
  unknownsAcknowledged: boolean;
  reviewComplete: boolean;
  createdAt: string;
  updatedAt: string;
  model: string;
  approvedVisitId?: string;
  /** Set when this draft amends an approved visit, which stays unchanged. */
  amendsVisitId?: string;
  amendmentReason?: string;
};
export type Visit = Draft & {
  id: string;
  draftId: string;
  status: "approved";
  approvedAt: string;
  idempotencyKey: string;
};
export type ClinicState = {
  version: number;
  patients: Patient[];
  drafts: Draft[];
  visits: Visit[];
};
export type Capabilities = {
  extractionProvider?: "none" | "gemini" | "ollama" | "openai";
  mode: "demo" | "clinic";
  speech: boolean;
  extraction: boolean;
  /** Spoken correction instructions can be interpreted. */
  corrections?: boolean;
  /** Patient handouts can be written. */
  handouts?: boolean;
  /** Backup extraction provider the doctor may choose after a failure. */
  fallback?: "gemini" | "ollama" | "openai" | null;
  languages: typeof languages;
  testedLanguages: string[];
  limits: { maxMinutes: number };
  auth: { url: string; anonKey: string } | null;
};
export type AuditAction =
  | "view-draft"
  | "view-visit"
  | "approve"
  | "amend"
  | "export-fhir"
  | "export-patient"
  | "handout";
/** One entry in the append-only access log. */
export type AuditEvent = {
  at: string;
  clinicId: string;
  doctorId: string;
  action: AuditAction;
  targetId: string;
  patientId?: string;
};
/** The clinic's day: drafts still to approve, and visits approved today. */
export type DaySummary = {
  drafts: {
    id: string;
    patientId: string;
    patientName: string;
    updatedAt: string;
    complaint: string | null;
    amendment: boolean;
  }[];
  approved: {
    id: string;
    patientId: string;
    patientName: string;
    approvedAt: string;
    complaint: string | null;
  }[];
};
/** An approved visit whose record mentions a search term. */
export type VisitSearchHit = {
  visitId: string;
  patientId: string;
  patientName: string;
  approvedAt: string;
  /** Where it matched: a field label or "Medication". */
  where: string;
  snippet: string;
};
/** A take-home note in the patient's language, written from an approved visit. */
export type PatientHandout = {
  language: string;
  summary: string;
  /** Names and doses are copied from the record; only instructions are written. */
  medicines: {
    name: string;
    dose: string | null;
    instructions: string | null;
  }[];
  tests: string | null;
  followUp: string | null;
  allergies: string | null;
};
/** One change proposed from a spoken correction; applied only by the doctor. */
export type CorrectionProposal =
  | {
      kind: "field";
      field: FieldKey;
      before: string | null;
      after: string | null;
      note: string;
    }
  | {
      kind: "medication";
      medicationId: string;
      medicationField: (typeof medicationKeys)[number];
      before: string | null;
      after: string | null;
      note: string;
    };
export type StartInput = {
  patientId: string;
  consent: boolean;
  language: string;
  noteLanguage: string;
  sourceMode: Draft["sourceMode"];
};
export function blankField(id: string): SuggestedField {
  return {
    id,
    value: null,
    evidence: [],
    origin: "ai",
    review: "pending",
    flags: [],
  };
}
export function emptyNote(): Note {
  return {
    fields: Object.fromEntries(
      fieldKeys.map((k) => [k, blankField(k)]),
    ) as Note["fields"],
    medications: [],
  };
}
/**
 * Minimum quote length, in characters. Shorter quotes ("the", "ok") match
 * almost any segment and would establish no real provenance.
 */
export const MIN_EVIDENCE_CHARS = 4;
export function validateEvidence(
  refs: EvidenceRef[],
  segments: { id: string; text: string }[],
): boolean {
  return refs.every((ref) => {
    const quote = ref.quote.trim();
    const segment = segments.find((s) => s.id === ref.segmentId);
    if (!quote || !segment || !segment.text.includes(quote)) return false;
    // A very short segment ("No.") may be quoted only in full.
    return (
      [...quote].length >= MIN_EVIDENCE_CHARS || quote === segment.text.trim()
    );
  });
}
export function mergeTranscript(
  current: TranscriptSegment[],
  event: TranscriptSegment,
): TranscriptSegment[] {
  const existing = current.find((s) => s.id === event.id);
  if (existing?.final && !event.final) return current;
  return [...current.filter((s) => s.id !== event.id), event].sort(
    (a, b) => a.sequence - b.sequence,
  );
}
export const SOURCE_EDITED_FLAG =
  "The source transcript was edited. Re-check this value against it.";
/**
 * Applies a doctor's correction to a recognised segment. Keeps the first
 * recognised text for the audit trail, clears generated confirmations, and
 * flags generated values whose quotes no longer match.
 */
export function editSegmentText<
  T extends {
    fields: Note["fields"];
    medications: Medication[];
    reviewComplete: boolean;
    transcript: TranscriptSegment[];
  },
>(d: T, segmentId: string, text: string, now = new Date().toISOString()): T {
  const transcript = d.transcript.map((s) =>
    s.id === segmentId && s.text !== text
      ? {
          ...s,
          text,
          originalText: s.originalText ?? s.text,
          editedAt: now,
        }
      : s,
  );
  const next = invalidateForTranscriptChange({ ...d, transcript });
  const recheck = (f: SuggestedField): SuggestedField =>
    f.origin !== "doctor" &&
    f.evidence.some((e) => e.segmentId === segmentId) &&
    !validateEvidence(f.evidence, transcript) &&
    !f.flags.includes(SOURCE_EDITED_FLAG)
      ? { ...f, flags: [...f.flags, SOURCE_EDITED_FLAG] }
      : f;
  return {
    ...next,
    fields: Object.fromEntries(
      fieldKeys.map((k) => [k, recheck(next.fields[k])]),
    ) as Note["fields"],
    medications: next.medications.map((m) => ({
      ...m,
      ...Object.fromEntries(medicationKeys.map((k) => [k, recheck(m[k])])),
    })),
  };
}
export const SPEAKER_SUGGESTED_FLAG =
  "Speaker identified by AI from the words alone. Confirm the doctor said this.";
/** Segment id of hands-free text that has not been split into turns yet. */
export const RAW_CAPTURE_PREFIX = "raw-";
export function isRawCapture(d: {
  sourceMode: string;
  transcript: { id: string }[];
}): boolean {
  return (
    d.sourceMode === "conversation" &&
    d.transcript.length === 1 &&
    d.transcript[0].id.startsWith(RAW_CAPTURE_PREFIX)
  );
}
export type SpeakerBulkAction =
  | "confirm-suggested"
  | "alternate-doctor-first"
  | "alternate-patient-first"
  | "unknown-to-patient"
  | "unknown-to-doctor";
/**
 * Labels many final segments at once. Alternation suits a typical two-person
 * consultation; the doctor can still correct individual lines afterwards.
 * Every label the doctor applies here counts as confirmed.
 */
export function assignSpeakers(
  transcript: TranscriptSegment[],
  action: SpeakerBulkAction,
): TranscriptSegment[] {
  let turn = 0;
  return transcript.map((s) => {
    if (!s.final) return s;
    const decided = (speakerRole: TranscriptSegment["speakerRole"]) => ({
      ...s,
      speakerRole,
      speakerSource: "confirmed" as const,
    });
    switch (action) {
      case "confirm-suggested":
        return s.speakerSource === "suggested" ? decided(s.speakerRole) : s;
      case "alternate-doctor-first":
      case "alternate-patient-first": {
        const doctorFirst = action === "alternate-doctor-first";
        const role = (turn++ % 2 === 0) === doctorFirst ? "doctor" : "patient";
        return decided(role);
      }
      case "unknown-to-patient":
        return s.speakerRole === "unknown" ? decided("patient") : s;
      case "unknown-to-doctor":
        return s.speakerRole === "unknown" ? decided("doctor") : s;
    }
  });
}
export function resamplePcm(
  input: Float32Array,
  sampleRate: number,
): Int16Array {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000)
    throw new Error("Invalid sample rate");
  const ratio = sampleRate / 16000,
    output = new Int16Array(Math.floor(input.length / ratio));
  for (let i = 0; i < output.length; i++) {
    const start = Math.floor(i * ratio),
      end = Math.min(
        input.length,
        Math.max(start + 1, Math.floor((i + 1) * ratio)),
      );
    let value = 0;
    for (let j = start; j < end; j++) value += input[j];
    value = Math.max(-1, Math.min(1, value / (end - start)));
    output[i] = Math.round(value < 0 ? value * 32768 : value * 32767);
  }
  return output;
}
export function editField(
  field: SuggestedField,
  value: string,
): SuggestedField {
  return {
    ...field,
    value: value.trim() ? value : null,
    origin: "doctor",
    review: "pending",
    flags: [],
  };
}
/** Lists what the doctor has confirmed in local state, for a draft save. */
export function confirmationsOf(d: {
  fields: Note["fields"];
  medications: Medication[];
  reviewComplete: boolean;
}): NonNullable<DraftPatch["confirmations"]> {
  return {
    fields: fieldKeys.filter((k) => d.fields[k].review === "confirmed"),
    medications: d.medications.filter((m) => m.confirmed).map((m) => m.id),
    reviewComplete: d.reviewComplete,
  };
}
/**
 * After the transcript changes, generated values must be re-checked against
 * it: clear their confirmation, every medication confirmation, and the
 * overall review. Doctor-entered values are unaffected.
 */
export function invalidateForTranscriptChange<
  T extends {
    fields: Note["fields"];
    medications: Medication[];
    reviewComplete: boolean;
  },
>(d: T): T {
  return {
    ...d,
    fields: Object.fromEntries(
      fieldKeys.map((k) => [
        k,
        d.fields[k].origin === "doctor"
          ? d.fields[k]
          : { ...d.fields[k], review: "pending" },
      ]),
    ) as Note["fields"],
    medications: d.medications.map((m) => ({ ...m, confirmed: false })),
    reviewComplete: false,
  };
}
type ApprovalInput = {
  reviewComplete: boolean;
  unknownsAcknowledged: boolean;
  fields: Record<string, { review: string; flags: string[] }>;
  medications: ({ confirmed: boolean } & Partial<Medication>)[];
  captureGaps: string[];
  gapsAcknowledged: boolean;
  gapResolution?: string;
};
export function canApprove(d: ApprovalInput): boolean {
  return (
    d.reviewComplete &&
    d.unknownsAcknowledged &&
    Object.values(d.fields).every(
      (f) => f.review === "confirmed" && f.flags.length === 0,
    ) &&
    d.medications.every(
      (m) =>
        m.confirmed &&
        medicationKeys.every(
          (k) =>
            !m[k] || (m[k]!.review === "confirmed" && m[k]!.flags.length === 0),
        ),
    ) &&
    (d.captureGaps.length === 0 ||
      (d.gapsAcknowledged && Boolean(d.gapResolution?.trim())))
  );
}
export type ApprovalBlockers = {
  /** Fields not yet confirmed, or still carrying flags. */
  fields: FieldKey[];
  /** Generated fields whose source quote no longer matches the transcript. */
  evidence: FieldKey[];
  /** Medication ids that are unconfirmed or have unverifiable sources. */
  medications: string[];
  reviewComplete: boolean;
  unknownsAcknowledged: boolean;
  gaps: boolean;
};
/** Everything standing between a draft and approval, item by item. */
export function approvalBlockers(d: {
  fields: Note["fields"];
  medications: Medication[];
  transcript?: { id: string; text: string }[];
  reviewComplete: boolean;
  unknownsAcknowledged: boolean;
  captureGaps: string[];
  gapsAcknowledged: boolean;
  gapResolution?: string;
}): ApprovalBlockers {
  const sourceOk = (f: SuggestedField) =>
    !d.transcript ||
    f.origin === "doctor" ||
    (validateEvidence(f.evidence, d.transcript) &&
      (f.value === null || f.evidence.length > 0));
  return {
    fields: fieldKeys.filter(
      (k) => d.fields[k].review !== "confirmed" || d.fields[k].flags.length,
    ),
    evidence: fieldKeys.filter((k) => !sourceOk(d.fields[k])),
    medications: d.medications
      .filter(
        (m) =>
          !m.confirmed ||
          medicationKeys.some(
            (k) =>
              m[k].review !== "confirmed" ||
              m[k].flags.length > 0 ||
              !sourceOk(m[k]),
          ),
      )
      .map((m) => m.id),
    reviewComplete: !d.reviewComplete,
    unknownsAcknowledged: !d.unknownsAcknowledged,
    gaps:
      d.captureGaps.length > 0 &&
      (!d.gapsAcknowledged || !d.gapResolution?.trim()),
  };
}
export function hasBlockers(b: ApprovalBlockers): boolean {
  return (
    b.fields.length > 0 ||
    b.evidence.length > 0 ||
    b.medications.length > 0 ||
    b.reviewComplete ||
    b.unknownsAcknowledged ||
    b.gaps
  );
}
/** A plain-language list of what remains, naming each field. */
export function describeBlockers(
  b: ApprovalBlockers,
  medications: { id: string }[],
): string[] {
  const label = (keys: FieldKey[]) =>
    keys.map((k) => fieldLabels[k]).join(", ");
  const medNames = b.medications.map(
    (id) => `Medication ${medications.findIndex((m) => m.id === id) + 1}`,
  );
  const out: string[] = [];
  if (b.evidence.length)
    out.push(`Source changed — correct or re-enter: ${label(b.evidence)}`);
  const unconfirmed = b.fields.filter((k) => !b.evidence.includes(k));
  if (unconfirmed.length) out.push(`Confirm: ${label(unconfirmed)}`);
  if (medNames.length) out.push(`Check: ${medNames.join(", ")}`);
  if (b.gaps) out.push("Document the missing audio and acknowledge it");
  if (b.unknownsAcknowledged)
    out.push("Acknowledge information marked as not mentioned");
  if (b.reviewComplete) out.push("Tick the final review confirmation");
  return out;
}
export * from "./allergies";
export * from "./continuity";
export * from "./vitals";
export * from "./review";

/**
 * Records saved before a field existed lack it. Fill missing fields with
 * blanks when reading, so older drafts and visits keep working.
 */
export function upgradeState(state: ClinicState): ClinicState {
  const fill = <T extends { fields: Note["fields"] }>(r: T): T =>
    fieldKeys.every((k) => r.fields[k])
      ? r
      : {
          ...r,
          fields: Object.fromEntries(
            fieldKeys.map((k) => [k, r.fields[k] ?? blankField(k)]),
          ) as Note["fields"],
        };
  return {
    ...state,
    drafts: state.drafts.map(fill),
    visits: state.visits.map(fill),
  };
}
export * from "./prescriptions";
