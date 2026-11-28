# ClinicScribe product specification

Date: 27 November 2026
Status: proposed for approval; documentation only.

## Product and audience

ClinicScribe is a doctor-facing consultation documentation assistant for Indian outpatient clinics. It listens to a consented conversation and prepares a structured form. The doctor remains responsible for reviewing, correcting, and approving it. Patients are conversation participants; they do not need accounts or a separate interface.

The problem is repetitive documentation after each consultation. The intended benefit is less time preparing records, without increasing clinically significant errors. The pilot hypothesis is 30-60 minutes saved per doctor per day, measured after review and corrections; this is a target, not a demonstrated result for this product.

## Approval and hackathon constraints

- Do not implement the application until the user approves the plan.
- Before implementation, reconcile this scope with the actual Round 2 brief and any mandatory Docker template, submission requirements, or evaluation rules.
- Build the hackathon prototype with fictional patients and synthetic consultations only.
- No paid subscriptions or new external accounts are provisioned during planning.
- Proposed deployment and provider accounts remain implementation dependencies.

## Scope of the first working version

A single clinic, doctor sign-in, patient search and creation, patient visit history, consented microphone recording, live transcription, editable draft form, source transcript references, typed and voice corrections, explicit approval, and a durable new visit.

A labelled sample-transcript mode works without paid APIs. Live capture and AI output must never be simulated without a visible label.

The application stores records centrally for its own clinic. It does not claim to update Narayana or any other hospital system.

## End-to-end flow

1. Doctor signs in and selects a fictional patient.
2. Patient header shows name, patient identifier, and age; previous visits appear below.
3. Start opens consent and language controls. Show what is recorded, where processing occurs, and the audio retention policy before asking for permission.
4. After consent and microphone access, show listening status, elapsed recording time, waveform, and transcript. Spoken feedback is optional and uses the selected supported output language.
5. Pause stops audio transmission and microphone capture; resume starts a new capture segment. Silence ends an utterance, not the consultation. Finish is explicit.
6. Finish flushes final transcript events and releases microphone resources. Empty or interrupted captures need a visible explanation before extraction.
7. Generate an automatically filled draft form from final transcript segments. Nothing is saved as an approved consultation yet.
8. Review source references, correct values, verify all filled fields and medication details, and resolve flags. Dictated edits are proposals until accepted.
9. Save draft preserves progress. Approve and submit atomically creates the approved visit; repeated clicks do not duplicate it.
10. Show confirmation only after durable save. A failed save preserves the editable draft and offers retry.

## Output fields

Main complaint; symptom history; relevant past history; allergies; examination findings; doctor-stated assessment; medications; tests; follow-up.

Medications have separate name, dose, unit, route, frequency, and duration fields, each nullable when not stated. The app must not infer a missing dose, translate a medicine name, turn a patient's medication history into a new prescription, or interpret absence of mention as a negative finding.

Each populated AI suggestion links to one or more transcript segment IDs and exact supporting quotes. A link supports traceability, not proof of clinical correctness. Human additions are explicitly marked doctor-entered.

Every field is editable. Missing values use null internally and a Not mentioned placeholder visually. Preserve original transcript text; translated notes never replace the source.

The visible form state is Draft — awaiting doctor review. The actions are Save draft and Approve and submit. Unknown allergies are permitted only when the doctor explicitly acknowledges that they were not established; do not pressure the user to invent an answer.

Approved records are immutable in the MVP. Corrections to submitted records use a new linked amendment later; never silently replace history.

## Language scope

Aim to support all 22 scheduled Indian languages plus English through the selected speech provider. Explicitly include Hindi, Bengali, Telugu, Marathi, Tamil, Urdu, Gujarati, Kannada, Malayalam, Odia, Punjabi, and Assamese in product demonstrations and language controls where provider-supported.

Separate three labels: provider-supported, tested in this build, and sample-only. The three-day acceptance set is English, Hindi-English, Tamil-English, and Kannada-English with synthetic audio and fluent-speaker review where available. Other languages remain available when provider-supported but are not advertised as validated.

Automatic detection and code mixing must be tested independently. Retain original scripts and natural mixed-language text. Do not claim identical medical accuracy across languages.

Final note language is chosen independently. English is the first verified extraction output; supported Indic outputs use the same structured schema and require review. Spoken feedback coverage is a separate capability: use available installed browser voices, otherwise display translated text and explain that spoken feedback is unavailable. Lack of a TTS voice must not block recording or saving.

## Noise, uncertainty, and speaker handling

Request browser echo cancellation and noise suppression where available. Show a microphone level check; recommend moving the microphone when input clips or is too quiet. Do not promise noise elimination or guaranteed error detection.

Use provider uncertainty signals only when actually supplied. Do not manufacture confidence percentages. The doctor reviews every field even when no flag exists.

Live speaker diarization is not assumed. Label unknown speakers honestly. Provider speaker IDs do not by themselves identify doctor versus patient. Offer manual role assignment and corrections. Never classify an assessment as doctor-stated unless the source role is verified; otherwise flag it.

Overlap and missing audio may go undetected. Disconnection, audio buffer overflow, or sequence gaps create explicit coverage-gap warnings. A draft with unresolved capture gaps cannot be approved without doctor-supplied corrections and acknowledgment.

## Visual and interaction requirements

White and soft-neutral surfaces, teal primary action, dark text, clear clinical typography, generous form spacing, and restrained motion. Use text and icons alongside status colours.

Persistent patient header; laptop transcript/form split view; stacked mobile layout; keyboard accessible controls; visible focus; readable Indic fonts and RTL support for Urdu.

Status messages: Ready when you are. Start your consultation, and I’ll prepare the notes.
Draft ready: Your draft is ready. Please review the highlighted details.
Uncertainty: Some details weren’t clear. Please review these sections.
Submission: Consultation submitted successfully.

## Data, privacy, and integrity

Doctor-scoped clinic access enforced on the server and through database row-level security. API keys remain server-side. Consent records include policy version and timestamp.

Do not store raw audio in the database or object storage in the MVP. Keep only a bounded, in-memory browser recording for replay until submission, discard, or tab closure. Stop capture on pause, finish, navigation, and unmount. Provider processing and retention are disclosed separately; local deletion does not prove deletion by a third-party provider.

Do not log audio, transcript bodies, or clinical note bodies. Approved records include doctor ID, consent reference, source mode, model version, approval time, and revision. No claims of regulatory certification or production readiness.

## Acceptance and non-goals

The demo must complete capture -> autofill -> edit -> approve -> reopen saved visit. It must also work with a visibly labelled sample transcript.

No independent diagnosis, prescription recommendations, emergency triage, cross-hospital interoperability, patient app, billing, or unsupported claims about time savings.

Approval requires all populated fields reviewed, all medication entries explicitly confirmed, all uncertainty flags resolved, a valid consent reference, and matching patient/clinic ownership.

## Evidence consulted

These sources support implementation choices, not guaranteed product performance:
- Sarvam speech overview: https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/overview
- Sarvam realtime streaming: https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/realtime-streaming
- OpenAI structured outputs: https://platform.openai.com/docs/guides/structured-outputs
- Gemini structured output: https://ai.google.dev/gemini-api/docs/structured-output
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Next.js App Router: https://nextjs.org/docs/app
- Browser microphone permission: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
