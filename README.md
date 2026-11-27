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

Open a fictional patient, capture a multilingual consultation, generate suggested form entries, edit by keyboard or voice, approve, and reopen the saved visit.

The stack is Next.js/TypeScript, a persistent Fastify API, and shared validated clinical-data contracts. Records use an atomic local demo file by default. Optional adapters support Supabase, Sarvam, Gemini, and local Ollama.

The user confirmed that Round 2 builds the idea submitted in Round 1. No API subscriptions or paid infrastructure have been provisioned. Samples are labelled as prepared examples, not live recognition or live AI extraction.

## Build roadmap

The complete [implementation plan](docs/superpowers/plans/2026-11-27-clinicscribe.md) contains file responsibilities, API contracts, acceptance checks, and the three-day schedule.

- [x] Shared contracts: supported-language validation, transcript reconciliation, null-safe fields, source references.
- [x] Demo doctor access, patient profiles, search, patient creation, and persistent visit history.
- [x] Evidence-linked sample autofill, editable fields, source review, and correction previews.
- [x] Draft saving, stale-edit protection, medication review, idempotent approval, and immutable saved visits.
- [x] Sarvam/Gemini provider adapters, optional local Ollama extraction, and explicit provider selection.
- [x] Unit/API tests and browser coverage for the sample workflow, reload, and unsaved edits.
- [ ] Credentialed testing of microphone transcription, correction dictation, and live model output. Keys deferred at the user's request.
- [ ] Execute Supabase migration/RLS tests and the Docker image in a configured environment. Files and setup instructions are supplied.

## Free-first, with hosted options

The default `SPEECH_PROVIDER=none` and `EXTRACTION_PROVIDER=none` make no speech or model API requests. Use prepared samples or enter notes manually. `EXTRACTION_PROVIDER=ollama` enables a local model without hosted API charges once you install a suitable model.

Hosted options remain available: `SPEECH_PROVIDER=sarvam`, `EXTRACTION_PROVIDER=gemini`, and `APP_MODE=clinic` with Supabase. Free allowances vary by provider/account; no billing upgrade is automatic, and failed local extraction never falls back to a hosted service.

## Where to add keys later

Copy [.env.example](.env.example) to a root `.env` beside `package.json`. Add `SARVAM_API_KEY`, `GEMINI_API_KEY`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` as needed, select the corresponding provider, and restart the server. Never commit `.env` or use a Supabase service-role key.

See [setup and provider instructions](docs/setup.md), [demo walkthrough](docs/demo-script.md), [provider capabilities](docs/provider-check.md), and [evaluation limits](docs/evaluation.md).

## Verification

Latest local checks: **37 unit/API tests and 6 browser tests passed**, alongside lint, TypeScript, and the production build. Browser coverage includes save/reload, review gates, failed saves, draft reopening, unsaved-change protection, and 390/768/1440-pixel layouts.

Run `npm test`, `npm run lint`, `npm run typecheck`, `npm run test:e2e`, and `npm run build`. Browser tests use fictional records. Continuous integration runs these checks on pushes.

The working sample flow is independently testable without live credentials. Provider adapter tests do not establish clinical accuracy or successful account integration.

## Scope

The prototype is a single-clinic documentation assistant using fictional data. Hospital integrations, cross-hospital records, prescribing, diagnosis generation, and production clinical deployment are outside the hackathon scope.

Voice recognition and structured generation are fallible. Supported languages, tested languages, and demonstration fixtures will be labelled separately.
