# ClinicScribe

Voice-first consultation documentation for Indian doctors.

**Status: working local prototype. Live provider keys are intentionally unconfigured.**

ClinicScribe listens to a consented doctor-patient consultation and prepares an editable, automatically filled consultation form. The doctor checks the evidence, makes corrections, confirms medications, and approves the record before it joins the patient's visit history.

## Planning documents

- [Product specification](docs/product-spec.md)
- [Detailed implementation plan](docs/superpowers/plans/2026-11-27-clinicscribe.md)

## Run locally

Requires Node.js 24 LTS. Run `npm ci`, then `npm run dev`, and open **http://127.0.0.1:3000**. Select **Enter demo workspace**.

No account, API key, subscription, or Docker is required for the sample workflow. Only fictional data belongs in this prototype.

## Working demonstration

Open a fictional patient, capture a multilingual consultation, generate suggested form entries, edit by keyboard or voice, approve, and reopen the saved visit. Approved visits can be printed or saved as PDF, and corrected through linked amendments that leave the original unchanged.

The stack is Next.js/TypeScript, a persistent Fastify API, and shared validated clinical-data contracts. Records use an atomic local demo file by default. Optional adapters support Supabase, Sarvam, OpenAI, Gemini, and local Ollama.

The user confirmed that Round 2 builds the idea submitted in Round 1. AI extraction runs on OpenAI (`gpt-6-luna`) when `EXTRACTION_PROVIDER=openai` and a key are set; no other paid service is provisioned. Samples are always labelled as prepared examples, not live recognition or live AI extraction.

## Build roadmap

The complete [implementation plan](docs/superpowers/plans/2026-11-27-clinicscribe.md) contains file responsibilities, API contracts, acceptance checks, and the three-day schedule.

- [x] Shared contracts: supported-language validation, transcript reconciliation, null-safe fields, source references.
- [x] Demo doctor access, patient profiles, search, patient creation, and persistent visit history.
- [x] Evidence-linked sample autofill, editable fields, source review, and correction previews.
- [x] Draft saving, stale-edit protection, medication review, idempotent approval, and immutable saved visits.
- [x] Sarvam/Gemini provider adapters, optional local Ollama extraction, and explicit provider selection.
- [x] OpenAI extraction (`EXTRACTION_PROVIDER=openai`, default model `gpt-6-luna`), verified live on the synthetic evaluation cases.
- [x] Unit/API tests and browser coverage for the sample workflow, reload, and unsaved edits.
- [x] Review flow: confirmations survive saving, approval errors name each blocking field, keyboard review (Ctrl+Enter, Alt+N), autosave, and a previous-visits panel with recorded allergies.
- [x] Capture: real pause/resume on one speech session, bulk speaker labels, and doctor corrections to recognised text with an audit trail.
- [x] Extraction: provider errors shown to the doctor, a minimum length for evidence quotes, and partial acceptance that flags unverifiable values instead of discarding the note.
- [x] Records: linked amendments, print/PDF, normalised Supabase tables (migration 002), and persistent sliding sessions with Supabase token refresh.
- [x] Evaluation harness (`npm run eval`, `npm run eval:speakers`) with 16 synthetic multilingual cases; CI runs the live eval with `--strict` when an `OPENAI_API_KEY` secret is set.
- [ ] Credentialed testing of live microphone transcription (Sarvam) and correction dictation. Live model output is tested with OpenAI only.
- [x] Hands-free capture with Wispr Flow: one box takes both voices; preparing the form splits it into turns and suggests speakers (spoken labels such as "Doctor:" are honoured). Prescriptions or assessments resting on a suggested speaker are flagged for the doctor.
- [x] Doctor dictation mode, recorded as the doctor's own words, and spoken corrections ("the dose is 500, not 650") previewed before they apply.
- [x] Patient handout: a plain-language take-home note in any of the 22 languages, written only from the approved record, with medicine names and doses copied from it, printable on its own.
- [x] Allergy checks: a prescribed medicine that matches an allergy recorded this visit or earlier (same medicine, same class, or a known cross-reaction such as penicillin and cephalosporins) shows a warning. Rule-based with Indian brand names; it warns and never blocks.
- [x] Structured prescriptions: spoken frequencies and durations (including Hindi and Hinglish, such as "din mein do baar", "teen din") are read as Indian notation (1-0-1, BD, TDS, SOS) beside the field, and approved visits print a ℞ table.
- [x] Continuity between visits: the previous-visits panel offers to carry forward past history, allergies and the last visit's prescriptions (as patient-reported medicines). Nothing is copied automatically; carried values count as the doctor's entries and still need confirming.
- [x] Vitals field: dictated vitals are recorded in standard notation (BP 150/96 mmHg, temperature 101.4 °F) and implausible numbers (pulse 8, SpO2 198) are flagged as probably misheard. Older records gain the field when read.
- [x] Check first: generated fields that are flagged, rest on an AI-suggested speaker, quote edited text, or have no source are marked and listed at the top of the form. Records show which model and prompt version drafted them.
- [x] Optional backup model (`EXTRACTION_FALLBACK`): after a failed attempt the doctor can choose **Try backup model**; it is never used automatically and records are labelled "(backup)".
- [x] Access log and patient export: every opened, approved, amended or exported record is logged append-only (shown in Service status), and **Export records** downloads a patient's approved visits with FHIR bundles. Audio is never stored on the server; transcripts are kept as the evidence behind each value. Clinic mode needs migration 003.
- [x] Poor connections: draft edits are kept in the tab's session storage (cleared when the tab closes or on sign-out); autosave pauses offline and saves on reconnect, and a reload offers to restore newer edits from the tab.
- [x] FHIR R4 export of approved visits (document bundle shaped like ABDM's OP consultation record, plain-text content, valid internal references). Not validated against ABDM profiles.
- [x] Hindi interface: an English/हिन्दी switch in the sidebar covers navigation, the directory, Today, starting a consultation, form field labels and the main actions. The choice is remembered; clinical content is never translated.
- [x] Today panel: drafts waiting for approval (oldest first) and visits approved since local midnight, one click to open.
- [x] Search by symptom, finding or medicine across approved visits from the patient directory.
- [x] One public port: the browser calls `/api` and Next.js forwards it, so hosts expose only port 3000. Per-visitor rate limits behind proxies (`TRUST_PROXY`) and an optional demo reset (`DEMO_RESET_HOURS`). See [deploying on one port](docs/setup.md#deploying-on-one-port).
- [x] Docker image built and run (29 Nov 2026): one exposed port serves the page and `/api`, the API port stays inside the container, and the process runs as the unprivileged `node` user.
- [ ] Execute the Supabase migrations (001, 002 and 003) with RLS tests in a configured Supabase project. Files and setup instructions are supplied.

## Free-first, with hosted options

The defaults in `.env.example` (`SPEECH_PROVIDER=none`, `EXTRACTION_PROVIDER=none`) make no speech or model API requests. Use prepared samples or enter notes manually. `EXTRACTION_PROVIDER=ollama` enables a local model without hosted API charges once you install a suitable model.

Hosted options: `SPEECH_PROVIDER=sarvam`, `EXTRACTION_PROVIDER=openai` or `gemini`, and `APP_MODE=clinic` with Supabase. Free allowances vary by provider/account; no billing upgrade is automatic, and failed local extraction never falls back to a hosted service.

## Where to add keys later

Copy [.env.example](.env.example) to a root `.env` beside `package.json`. Add `SARVAM_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` as needed, select the corresponding provider, and restart the server. Never commit `.env` or use a Supabase service-role key.

See [setup and provider instructions](docs/setup.md), [demo walkthrough](docs/demo-script.md), [provider capabilities](docs/provider-check.md), and [evaluation limits](docs/evaluation.md).

## Verification

Latest local checks: **113 unit/API tests and 17 browser tests passed**, alongside lint, TypeScript, and the production build. Browser coverage includes save/reload, review gates, failed saves, draft reopening, unsaved-change protection, keyboard review, amendments, autosave, and 390/768/1440-pixel layouts.

Run `npm run eval -- --provider fixture|openai|gemini|ollama` to score extraction on the synthetic cases in `eval/cases/` (see [evaluation limits](docs/evaluation.md)).

Run `npm test`, `npm run lint`, `npm run typecheck`, `npm run test:e2e`, and `npm run build`. Browser tests use fictional records. Continuous integration runs these checks on pushes.

The working sample flow is independently testable without live credentials. Provider adapter tests do not establish clinical accuracy or successful account integration.

## Scope

The prototype is a single-clinic documentation assistant using fictional data. Hospital integrations, cross-hospital records, prescribing, diagnosis generation, and production clinical deployment are outside the hackathon scope.

Voice recognition and structured generation are fallible. Supported languages, tested languages, and demonstration fixtures will be labelled separately.
