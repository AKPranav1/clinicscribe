# ClinicScribe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Proposed. User approval is required before any application implementation. Skill references above are planning-workflow references, not evidence that those skills are installed. Resolve the available execution workflow at implementation time.

**Goal:** Demonstrate a consented multilingual consultation becoming an editable, evidence-linked form that a doctor approves into a durable patient timeline.

**Architecture:** A Next.js client captures audio and displays transcripts/forms. A persistent Node.js/Fastify server authenticates requests, proxies speech over WebSocket, extracts structured notes, and performs record mutations; Supabase provides Auth and Postgres with clinic-scoped RLS. Provider adapters and an explicit fixture mode keep the core workflow testable without API keys.

**Tech Stack:** TypeScript, Next.js/React, CSS/Tailwind, Fastify plus WebSocket, Zod, Supabase Auth/Postgres, Sarvam Saaras v4, Gemini JSON-schema extraction, Vitest, Playwright. Pin supported stable package versions and a compatible Node LTS at implementation start; do not select prereleases.

**Spec:** [Product specification](../../product-spec.md)

## Global Constraints

- Do not implement the application until the user approves the plan.
- Before implementation, reconcile this scope with the actual Round 2 brief and any mandatory Docker template, submission requirements, or evaluation rules.
- Build the hackathon prototype with fictional patients and synthetic consultations only.
- No paid subscriptions or new external accounts are provisioned during planning.
- Proposed deployment and provider accounts remain implementation dependencies.

## Review Focus

- Wrong patient or another clinic's ID: deny reads and writes; active patient cannot change underneath recording or review. Task 2 and Task 6 tests.
- Negation, uncertain doses, and patient-reported medicines: preserve uncertainty and provenance; do not convert them into prescriptions or negative findings. Task 4 tests.
- Network loss, delayed transcript events, and repeated partials: preserve finalized text once, report coverage gaps, never silently regenerate over doctor edits. Task 3 and Task 5 tests.
- Double submission, stale drafts, and save failure: one approved record per draft; conflict detection and preserved edits. Task 6 tests.
- Permission denial, tab exit, and missing language/TTS support: release capture resources, offer a labelled fallback, never silently switch languages. Task 3 and Task 7 tests.

## Proposed scope and tradeoffs

Deliver one clinic, authenticated doctors, a small fictional patient list, live capture, autofill, editing, approval, and history. All major Indian languages stay in the product scope; verify the provider capability list and label tested versus untested languages. Start manual verification with English, Hindi-English, Tamil-English, and Kannada-English. Seek fluent-speaker review for any language presented as validated.

Hospital integration is deferred. Saved records belong to this app's clinic database. Live doctor/patient speaker identification is not a guaranteed streaming capability; ambiguous roles are visibly unresolved. A longer batch transcription/diarization pass is optional after the core demo, not a dependency.

Use Gemini through a small extraction adapter with the model ID in configuration. Validate the exact currently available structured-output model at implementation start. This is a proposed provider choice, not a requirement to create a new paid account.

Wispr Flow can assist us while building and can dictate into transcript/correction inputs. Do not assume it exposes a public ambient-transcription API; use Sarvam for the app's consultation audio unless hackathon rules specify otherwise.

## Implementation file map

No files below exist yet; these are planned paths.

- `apps/web/app/`: sign-in, patient directory, patient profile, consultation, visit details.
- `apps/web/features/patients/`: patient search, header, and visit timeline.
- `apps/web/features/consultation/`: consent dialog, recorder, transcript, editable form, evidence drawer, approval footer.
- `apps/web/lib/audio/`: microphone lifecycle, AudioWorklet capture, PCM resampling, short-lived replay buffer.
- `apps/web/lib/api.ts`: authenticated HTTP/WebSocket client and typed errors.
- `apps/server/src/auth.ts`: verified access tokens and clinic membership.
- `apps/server/src/routes/`: patients, consultations, drafts, submit, capabilities, streaming.
- `apps/server/src/providers/`: Sarvam speech, Gemini extraction, fixture adapters.
- `apps/server/src/services/`: extraction validation, draft revisions, approval transaction.
- `packages/contracts/src/`: shared Zod schemas, state types, supported-language registry.
- `supabase/migrations/`: clinic, patient, consultation, draft, approval, and RLS migrations.
- `fixtures/`: fictional transcripts, approved expected fields, noise/overlap test cases.
- `tests/e2e/`: complete browser workflow and failure paths.
- `docs/demo-script.md`, `docs/evaluation.md`: demonstration and measured results.

## Shared contracts and API decisions

- `TranscriptSegment`: `{id, sequence, startMs, endMs, text, languageCode, speakerId, speakerRole, final}`. Role is doctor, patient, other, or unknown; unknown is the default.
- `EvidenceRef`: `{segmentId, quote}`; the server checks that the segment exists and quote matches.
- `SuggestedField`: `{id, value: string|null, evidence: EvidenceRef[], origin: "ai"|"doctor", review: "pending"|"confirmed", flags: string[]}`.
- `MedicationEntry`: separate SuggestedField values for name, dose, unit, route, frequency, duration; source category is historical, doctor-prescribed, or unclear.
- `ConsultationDraft`: `{id, patientId, clinicId, revision, sourceMode, consentId, transcript, fields, medications, captureGaps, status}`.
- `status`: draft or approved. Recorder state is separately idle, requesting, recording, paused, reconnecting, finishing, stopped, or failed.
- `ApiError`: `{code, message, retryable}`; no clinical text in error logs.
- HTTP routes: `GET /capabilities`; `GET/POST /patients`; `GET /patients/:id/visits`; `POST /consultations`; `POST /consultations/:id/extract`; `PATCH /drafts/:id`; `POST /drafts/:id/corrections`; `POST /drafts/:id/submit`; `GET /visits/:id`.
- WebSocket: `/consultations/:id/stream`; authenticated handshake through a short-lived single-use ticket obtained over authenticated HTTP, never a long-lived provider key or session token in a URL.
- Every draft mutation carries expected revision. Submission also carries an idempotency key.
- No raw audio persistence; browser replay buffer expires on submission, discard, or tab closure.

## Task 1: Prove speech capability and establish contracts

**Estimated effort:** 2-3 hours; first implementation gate.

**Files:** Create `packages/contracts/src/{consultation,languages,events}.ts`, `apps/server/src/providers/{speech,fixtures}.ts`, `fixtures/transcripts/*.json`, `tests/contracts.test.ts`, `docs/provider-check.md`.

**Interfaces:** Produces the shared types above and `SpeechProvider.connect(config: SpeechConfig): Promise<SpeechSession>`. SpeechSession exposes sendAudio, pause, finish, close, and typed event callbacks. `getCapabilities(): Promise<Capabilities>` reports provider-supported, tested, sample-only, and TTS coverage separately.

- [ ] Confirm hackathon statement/template compatibility before scaffolding; adapt paths without discarding a supplied template.
- [ ] Write tests `invalidLanguageRejected`, `sourceQuoteMustMatch`, and `missingClinicalValueStaysNull`; assert unsupported codes fail, incorrect quotes fail, and null never becomes a negative finding.
- [ ] Run `npm run test -- tests/contracts.test.ts`; expect the new assertions to fail before contracts exist.
- [ ] Implement schemas and capability registry; configure provider credentials only in server environment files.
- [ ] Run the same tests; expect all passing.
- [ ] Run a small real speech probe using synthetic English and mixed-language audio; record actual partial/final events, format, latency, errors, language detection, and missing features. No credentials means explicitly fixture-only status, not a claim of live support.
- [ ] Record the provider decision. Expected live format is mono PCM at 16 kHz; verify API limits and event names against current docs.
- [ ] Commit the capability proof and contracts after verification.

**Exit condition:** We know what the real service supports and have a truthful fallback before building a polished recorder.

## Task 2: Patient directory, authentication, and persistent records

**Estimated effort:** 3-4 hours.

**Files:** Create `apps/web/app/{login,patients}/page.tsx`, `apps/web/app/patients/[patientId]/page.tsx`, `apps/web/features/patients/*.tsx`, `apps/server/src/{auth,db}.ts`, `apps/server/src/routes/patients.ts`, `supabase/migrations/001_clinic_records.sql`, `tests/patients.test.ts`, `supabase/tests/access.sql`.

**Interfaces:** Consumes contract schemas. Produces `requireDoctor(token: string): Promise<DoctorContext>`, `listPatients(ctx, query): Promise<Patient[]>`, `getPatientVisits(ctx, patientId): Promise<VisitSummary[]>`.

- [ ] Write tests for missing authentication, foreign-clinic patient IDs, and a legitimate doctor's list/history.
- [ ] Run `npm run test -- tests/patients.test.ts`; expect failures before implementation.
- [ ] Create migrations for clinics, memberships, patients, consultations, drafts, approved visits, and audit events; enforce ownership and draft/visit relations.
- [ ] Implement verified sign-in, doctor-scoped routes, RLS policies, and synthetic seed records. Scope the MVP to one clinic per doctor.
- [ ] Add directory, new-patient form, persistent patient header, and chronological visit history.
- [ ] Run `npm run test -- tests/patients.test.ts` and `supabase test db`; expect passing tests including direct database access isolation.
- [ ] Commit after checks.

**Exit condition:** A signed-in doctor can find a patient and reopen stored records; another clinic cannot access them.

## Task 3: Consented live capture and transcription

**Estimated effort:** 4-5 hours.

**Files:** Create `apps/web/features/consultation/{consent-dialog,recorder,transcript}.tsx`, `apps/web/lib/audio/{capture,pcm,replay-buffer}.ts`, `apps/web/public/audio-worklet.js`, `apps/server/src/routes/{consultations,stream}.ts`, `apps/server/src/providers/sarvam.ts`, `tests/{recorder,stream}.test.ts`.

**Interfaces:** Consumes SpeechProvider and DoctorContext. Produces `startCapture(options): Promise<CaptureSession>`, `reduceTranscript(state, event): TranscriptState`, and ordered final TranscriptSegment values. CaptureSession exposes pause, resume, finish, and dispose.

- [ ] Write tests for consent-before-capture, denied permission, silence, pause, unmount cleanup, duplicate/revised partials, connection loss, and final transcript flush.
- [ ] Run `npm run test -- tests/recorder.test.ts tests/stream.test.ts`; expect failing behavior assertions.
- [ ] Implement microphone input, browser noise-suppression constraints, actual sample-rate conversion to 16 kHz PCM, and bounded in-memory replay. Do not send MediaRecorder WebM directly to a PCM-only endpoint.
- [ ] Authenticate the stream proxy, enforce origin and session ownership, use sequence IDs, and replace interim text with finals rather than appending duplicates.
- [ ] Bound the prototype session to 15 minutes and replay memory to 32 MB; show a visible limit message rather than truncating silently. Cap reconnect buffering to 5 seconds and mark a gap on overflow.
- [ ] Implement pause/resume and finish flushing; show incomplete capture when a final acknowledgment is missing. Lock patient selection during capture/review.
- [ ] Run the two tests and a manual microphone smoke check; expect correct lifecycle and visible gaps.
- [ ] Commit after checks.

**Exit condition:** Real speech produces truthful live text; interruption cannot masquerade as a complete consultation.

## Task 4: Evidence-linked extraction into the autofill schema

**Estimated effort:** 3-4 hours.

**Files:** Create `apps/server/src/providers/{extraction,gemini}.ts`, `apps/server/src/services/{extract-note,validate-evidence}.ts`, `apps/server/src/routes/extract.ts`, `fixtures/expected/*.json`, `tests/extraction.test.ts`.

**Interfaces:** `extractNote(input: {segments: TranscriptSegment[], noteLanguage: string}): Promise<ExtractedNote>`; `validateEvidence(note, segments): ValidationResult`. Consumes final segments only; produces pending SuggestedField values.

- [ ] Write cases for negated symptoms, uncertain medication dose, historical medicine versus prescription, unverified doctor role, conflicting statements, missing allergy history, and transcript text that attempts to instruct the model.
- [ ] Assert missing fields remain null, no new treatment appears, original medicine strings are preserved, incorrect evidence IDs/quotes fail, and unknown-role assessments remain flagged.
- [ ] Run `npm run test -- tests/extraction.test.ts`; expect failures before extraction/validation exists.
- [ ] Implement schema-constrained generation, treat transcript as untrusted data, and validate output against both Zod and source references.
- [ ] Use a bounded retry for malformed provider output; after failure preserve transcript and offer manual entry. Structured JSON is not proof of medical accuracy.
- [ ] Run fixture tests; expect passing. Separately evaluate real outputs against clinician-authored synthetic expected records and record discrepancies.
- [ ] Commit after checks.

**Exit condition:** The visible form is grounded in the captured conversation and does not invent missing values.

## Task 5: Editable form, source review, and voice corrections

**Estimated effort:** 3-4 hours.

**Files:** Create `apps/web/features/consultation/{consultation-form,evidence-drawer,voice-correction,approval-footer}.tsx`, `apps/web/features/consultation/draft-state.ts`, `apps/server/src/routes/corrections.ts`, `tests/draft-state.test.ts`.

**Interfaces:** `applyFieldEdit(draft, fieldId, value): ConsultationDraft`; `proposeCorrection(draft, instruction): Promise<CorrectionProposal>`; `applyCorrection(draft, proposal, expectedRevision): ConsultationDraft`.

- [ ] Write tests showing manual edits survive regeneration, stale corrections fail, discarded proposals change nothing, and edits reset field/medication confirmation.
- [ ] Run `npm run test -- tests/draft-state.test.ts`; expect failing tests.
- [ ] Build actual inputs for every output field, medication rows, source excerpts, original/translated views, and a persistent Draft — awaiting doctor review label.
- [ ] Keep regenerated suggestions separate from doctor edits; require explicit merge. The correction microphone is distinct from ambient capture and proposes a diff before applying.
- [ ] Add English and supported-language feedback text; use available browser speech voices only when supported, with a visible text fallback. Never speak over an active consultation.
- [ ] Verify keyboard focus, Urdu direction, long Indic text, and 390/768/1440-pixel layouts.
- [ ] Run draft tests; expect passing. Commit after checks.

**Exit condition:** The doctor controls every value and can trace suggestions to source text before approving.

## Task 6: Draft saving, approval, and timeline integrity

**Estimated effort:** 2-3 hours.

**Files:** Create `apps/server/src/services/{drafts,approve}.ts`, `apps/server/src/routes/{drafts,submit,visits}.ts`, `supabase/migrations/002_approval_transaction.sql`, `tests/approval.test.ts`.

**Interfaces:** `saveDraft(ctx, draftId, expectedRevision, changes): Promise<ConsultationDraft>`; `approveDraft(ctx, draftId, expectedRevision, idempotencyKey): Promise<ApprovedVisit>`.

- [ ] Write tests for unconfirmed medications, unresolved flags/gaps, foreign patient IDs, missing consent, stale revisions, repeated clicks, concurrent submit requests, and a failed database transaction.
- [ ] Run `npm run test -- tests/approval.test.ts`; expect failures.
- [ ] Implement a database transaction that validates ownership/revision, checks review status, inserts one immutable visit, records approval provenance, and returns the existing visit for an identical idempotent retry.
- [ ] Confirm every populated field and each medication entry explicitly. Doctor-entered values get their own provenance. Optional unknown fields require acknowledgment rather than fabricated values.
- [ ] Save draft remains available before approval. On error preserve edits and do not announce success. Clear audio replay only after successful approval or explicit discard.
- [ ] Verify refresh/re-login reloads the saved visit and previous records remain unchanged.
- [ ] Run approval tests and database isolation tests; expect passing. Commit after checks.

**Exit condition:** Approve and submit creates exactly one durable visit with the doctor's final edited values.

## Task 7: Complete demonstration, evaluation, and deployment packaging

**Estimated effort:** 3-4 hours.

**Files:** Create `tests/e2e/{consultation,failures}.spec.ts`, `docs/{demo-script,evaluation,setup}.md`, `Dockerfile` or required template configuration, `.env.example`, `.github/workflows/ci.yml`.

**Interfaces:** Consumes the complete patient/capture/extraction/approval flow. Produces an HTTPS deployment package, documented environment contract, and reproducible demonstration.

- [ ] Write a failing E2E test: fictional patient -> consent -> sample transcript -> autofill -> change follow-up -> confirm fields -> submit -> refresh -> same saved visit once.
- [ ] Add denied-microphone, provider-unavailable, unsupported-language, blank capture, noisy/overlap fixture, capture-gap, missing-TTS, and failed-save paths.
- [ ] Run `npm run test:e2e`; expect failures where integration is incomplete.
- [ ] Complete the integration and fixture labels. Fixture mode never claims live recognition; no-key deployments explicitly identify their limitations.
- [ ] Package the persistent server and web app for HTTPS hosting with WebSocket support. Do not deploy the stream proxy as a short-lived serverless handler. Use the official template when required.
- [ ] Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `supabase test db`; all must exit successfully. These commands are planned, not run during this planning task.
- [ ] Manually rehearse a synthetic 60-90-second mixed-language consultation; review all medications and missing fields, make a voice correction, submit, and reopen history.
- [ ] Record actual documentation/review time, edit rate, omissions, critical errors, and language-specific failures. Report targets separately from observations; do not extrapolate a demo into proven clinical savings.
- [ ] Prepare walkthrough, setup instructions, known limitations, and idea-deck content against the actual submission brief. Commit verified deliverables.

**Exit condition:** The live workflow and labelled fallback are demonstrable, repeatable, and honest about limitations.

## Suggested three-day schedule

These are effort estimates, not hackathon deadline claims. Confirm the organiser's exact cutoff independently.

- Day 1: Task 1 capability proof; Task 2 auth/patients; Task 3 capture. Deliver a real transcript for a fictional consultation.
- Day 2: Task 4 extraction; Task 5 review/correction; begin Task 6. Deliver the complete autofill/edit workflow.
- Day 3: finish Task 6; Task 7 tests, deployment, and walkthrough. Freeze features before final rehearsal.

If time compresses, defer batch diarization, additional spoken UI translations, styling extras, and export. Preserve real capture, editable form, explicit approval, history, source evidence, and honest fallback labels.

## Dependencies before live implementation

User approval; actual hackathon problem statement/template; Sarvam and Gemini credentials supplied through local/server environment settings; Supabase project credentials or a local development stack; a deployment target supporting persistent WebSockets and HTTPS.

Do not ask the user to paste secrets into chat. No paid service is created or upgraded automatically. Existing accounts/providers can replace the proposed ones if the same contracts and language requirements are met.

## Self-review and approval checkpoint

Coverage checked: doctor-only interface, ambient consultation capture, consent, all-major-language scope, honest language validation, mixed speech, noise/accent handling, explicit autofill/edit/submit, patient timeline, voice corrections, draft integrity, and implementation pause.

Known limits: clinical accuracy remains unproven; ambient overlap is not always detectable; live speaker roles need human verification; audio deletion at third-party providers depends on their terms/configuration; production hospital integration is excluded.

Recommended execution: implement sequentially in this chat after approval, following the acceptance gates. A separate review workflow can be chosen at that point.

**Next action for the user:** review the scope, proposed services, and three-day priorities. Implementation begins only after explicit approval.
