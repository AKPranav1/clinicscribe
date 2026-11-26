# ClinicScribe

Voice-first consultation documentation for Indian doctors.

**Status: implementation approved; build in progress.**

ClinicScribe listens to a consented doctor-patient consultation and prepares an editable, automatically filled consultation form. The doctor checks the evidence, makes corrections, confirms medications, and approves the record before it joins the patient's visit history.

## Planning documents

- [Product specification](docs/product-spec.md)
- [Detailed implementation plan](docs/superpowers/plans/2026-11-27-clinicscribe.md)

## Proposed demonstration

Open a fictional patient, capture a multilingual consultation, generate suggested form entries, edit by keyboard or voice, approve, and reopen the saved visit.

The proposed stack is Next.js and TypeScript for the interface, a persistent Node.js/Fastify API and WebSocket service, Supabase for authentication and records, Sarvam for Indic speech recognition, and Gemini structured output for extraction.

The user confirmed that Round 2 builds the idea submitted in Round 1. No API subscriptions or paid infrastructure have been provisioned. A local fictional-data demonstration will work without provider credentials; live-provider features are labelled separately.

## Build roadmap

The complete [implementation plan](docs/superpowers/plans/2026-11-27-clinicscribe.md) contains file responsibilities, API contracts, acceptance checks, and the three-day schedule.

- [ ] 1. Speech capability checks and shared clinical-data contracts.
- [ ] 2. Doctor access, patient profiles, and persistent history.
- [ ] 3. Consented recording, pause/resume, and live transcription.
- [ ] 4. Evidence-linked autofill into the consultation form.
- [ ] 5. Doctor editing, source review, and voice correction proposals.
- [ ] 6. Draft saving, medication confirmation, and atomic approval.
- [ ] 7. End-to-end tests, responsive QA, Docker packaging, and demo instructions.

I will update this roadmap and push verified milestones as implementation progresses. Planned features are not presented as complete until checked.

## Scope

The prototype is a single-clinic documentation assistant using fictional data. Hospital integrations, cross-hospital records, prescribing, diagnosis generation, and production clinical deployment are outside the hackathon scope.

Voice recognition and structured generation are fallible. Supported languages, tested languages, and demonstration fixtures will be labelled separately.
