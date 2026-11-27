import {
  emptyNote,
  type ClinicState,
  type TranscriptSegment,
  type Visit,
} from "./index";
const conversation: Record<string, string[]> = {
  "en-IN": [
    "I have had a headache for three days. It gets worse in the evening.",
    "Did you take any medicine?",
    "I took paracetamol yesterday, but I do not remember the dose.",
    "Please return for a review in seven days.",
  ],
  "hi-IN": [
    "तीन दिन से सिरदर्द है। शाम को ज़्यादा होता है।",
    "क्या आपने कोई दवा ली?",
    "कल paracetamol लिया था, लेकिन dose याद नहीं है।",
    "सात दिन बाद review के लिए आइए।",
  ],
  "ta-IN": [
    "மூன்று நாட்களாக தலைவலி இருக்கிறது. மாலையில் அதிகமாகிறது.",
    "ஏதாவது medicine எடுத்தீர்களா?",
    "நேற்று paracetamol எடுத்தேன். Dose நினைவில் இல்லை.",
    "ஏழு நாட்களுக்குப் பிறகு review செய்ய வாருங்கள்.",
  ],
  "kn-IN": [
    "ಮೂರು ದಿನಗಳಿಂದ ತಲೆನೋವು ಇದೆ. ಸಂಜೆ ಹೆಚ್ಚಾಗುತ್ತದೆ.",
    "ಯಾವುದಾದರೂ medicine ತೆಗೆದುಕೊಂಡಿದ್ದೀರಾ?",
    "ನಿನ್ನೆ paracetamol ತೆಗೆದುಕೊಂಡೆ. Dose ನೆನಪಿಲ್ಲ.",
    "ಏಳು ದಿನಗಳ ನಂತರ review ಗೆ ಬನ್ನಿ.",
  ],
};
export const fixtureLanguages = Object.keys(conversation);
export function sampleSegments(language: string): TranscriptSegment[] {
  const text = conversation[language];
  if (!text) throw new Error("No sample conversation for this language");
  return text.map((value, i) => ({
    id: `sample-${language}-${i}`,
    sequence: i,
    startMs: i * 8000,
    endMs: (i + 1) * 8000,
    text: value,
    languageCode: language,
    speakerId: i % 2 ? "speaker-b" : "speaker-a",
    speakerRole: i % 2 ? "doctor" : "patient",
    final: true,
  }));
}
export function seedState(): ClinicState {
  const patients = [
    {
      id: "pt-meera",
      name: "Meera Krishnan",
      age: 34,
      sex: "Female",
      language: "ta-IN",
      initials: "MK",
      concern: "Headache · follow-up",
      lastVisit: "2026-11-20",
    },
    {
      id: "pt-arjun",
      name: "Arjun Desai",
      age: 42,
      sex: "Male",
      language: "hi-IN",
      initials: "AD",
      concern: "Routine consultation",
      lastVisit: "2026-11-18",
    },
    {
      id: "pt-lakshmi",
      name: "Lakshmi Rao",
      age: 58,
      sex: "Female",
      language: "kn-IN",
      initials: "LR",
      concern: "Scheduled review",
      lastVisit: "2026-11-15",
    },
    {
      id: "pt-rahul",
      name: "Rahul Banerjee",
      age: 27,
      sex: "Male",
      language: "bn-IN",
      initials: "RB",
      concern: "New consultation",
      lastVisit: null,
    },
    {
      id: "pt-fatima",
      name: "Fatima Shaikh",
      age: 46,
      sex: "Female",
      language: "ur-IN",
      initials: "FS",
      concern: "Follow-up consultation",
      lastVisit: "2026-11-12",
    },
  ].map((p) => ({ ...p, clinicId: "clinic-demo" }));
  const note = emptyNote();
  for (const f of Object.values(note.fields)) {
    f.origin = "doctor";
    f.review = "confirmed";
  }
  note.fields.complaint.value = "Follow-up consultation";
  note.fields.followUp.value = "Return for the scheduled review.";
  const visit: Visit = {
    ...note,
    id: "visit-demo-1",
    draftId: "previous-demo",
    patientId: "pt-meera",
    clinicId: "clinic-demo",
    doctorId: "doctor-demo",
    revision: 1,
    status: "approved",
    sourceMode: "sample",
    language: "en-IN",
    noteLanguage: "en-IN",
    consentId: "consent-demo",
    consentAt: "2026-11-20T09:30:00Z",
    consentPolicy: "demo-v1",
    transcript: [],
    captureGaps: [],
    gapsAcknowledged: false,
    unknownsAcknowledged: true,
    reviewComplete: true,
    createdAt: "2026-11-20T09:30:00Z",
    updatedAt: "2026-11-20T09:30:00Z",
    model: "fictional-seed",
    approvedAt: "2026-11-20T09:40:00Z",
    idempotencyKey: "seed",
  };
  return { version: 1, patients, drafts: [], visits: [visit] };
}
