# ClinicScribe

Voice-first consultation documentation for Indian doctors.

**Status: planning only. Implementation is waiting for the user's approval.**

ClinicScribe listens to a consented doctor-patient consultation and prepares an editable, automatically filled consultation form. The doctor checks the evidence, makes corrections, confirms medications, and approves the record before it joins the patient's visit history.

## Planning documents

- [Product specification](docs/product-spec.md)
- [Detailed implementation plan](docs/superpowers/plans/2026-11-27-clinicscribe.md)

## Proposed demonstration

Open a fictional patient, capture a multilingual consultation, generate suggested form entries, edit by keyboard or voice, approve, and reopen the saved visit.

The proposed stack is Next.js and TypeScript for the interface, a persistent Node.js/Fastify API and WebSocket service, Supabase for authentication and records, Sarvam for Indic speech recognition, and Gemini structured output for extraction.

No application has been built or deployed. No API subscriptions or paid infrastructure have been provisioned. The implementation plan must be reconciled with the actual Round 2 problem statement and supplied template before coding.

## Scope

The prototype is a single-clinic documentation assistant using fictional data. Hospital integrations, cross-hospital records, prescribing, diagnosis generation, and production clinical deployment are outside the hackathon scope.

Voice recognition and structured generation are fallible. Supported languages, tested languages, and demonstration fixtures will be labelled separately.
