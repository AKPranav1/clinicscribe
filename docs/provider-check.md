# Provider capability checkpoint

## Default

With the `.env.example` defaults no live provider is enabled. Sample mode uses a labelled prepared conversation and form. Manual transcript entry is available, including text dictated through Wispr Flow.

The configured submission build uses OpenAI (`gpt-6-luna`) for extraction. Speech remains unconfigured, so voice reaches the app through Wispr Flow dictation into the transcript box.

## Sarvam adapter

Implemented from the documented Saaras v4 realtime protocol: authenticated server-side WebSocket; 16 kHz mono PCM; partial/final transcript events; code-mixed original-script output; automatic language detection; end/session acknowledgment. It does not assume streaming speaker diarization or manufacture clinical confidence scores.

All 22 scheduled Indian languages plus English are listed. The current real-time endpoint uses `or-IN` for Odia. Supported is not the same as tested. Sarvam credentials are not configured; no live speech accuracy or latency result is claimed.

## Extraction adapters

OpenAI, Gemini and local Ollama share the same clinical-note schema and evidence validation. Provider-generated origin is forced to AI; nulls remain unknown; doctor review is required. Only the explicitly selected provider is used. A local failure does not activate a hosted fallback.

OpenAI uses Chat Completions with a strict JSON schema (length limits are removed for the request and enforced afterwards by the shared schema). It is the only provider run live; see [evaluation](evaluation.md) for results.

Capture modes and speakers:

- **Hands-free conversation**: Wispr Flow types both voices into one box. Preparing the form splits the text at sentence ends, applies spoken labels ("Doctor:", "मरीज़:", "Mother:"), and asks OpenAI to label the remaining sentences from their content. Those labels are stored as *suggested*. An assessment or doctor prescription that rests on a suggested speaker is flagged until the doctor confirms the field. The extraction model sees roles only, not whether they were suggested.
- **Dictate your note**: the text is the doctor's own speech, stored as the doctor.
- **Paste a transcript**: one segment with an unknown speaker. Assessments are flagged and doctor prescriptions are moved to "unclear".

Speakers are inferred from words alone. Sentences without punctuation that run two speakers together cannot be split, and short replies ("haan", "okay") are the least reliable.

Patient handouts (`/visits/:id/handout`, OpenAI only) are written from approved visits only. The model writes the summary and how to take each prescribed medicine; names and doses are copied from the record, historical medicines are left out, and any section the record lacks (tests, follow-up, allergies) is dropped even if the model writes one. The doctor should read the handout before giving it out.

Spoken corrections (`/drafts/:id/interpret-correction`, OpenAI only) turn an instruction into one proposed change to one field or medication attribute. Unclear or multi-part instructions are refused; nothing applies until the doctor previews and accepts it.

`EXTRACTION_FALLBACK` names a backup provider. It is offered only after an attempt fails with a provider error, as a **Try backup model** button; the doctor chooses it for that attempt, and the record's model label says "(backup)".

The sample fixture path is separate and cannot process arbitrary transcripts. User-entered values and medication corrections are protected from regeneration.

## Allergy checks

`packages/contracts/src/allergies.ts` compares each prescribed or unclear medicine with allergy statements from this visit and earlier approved visits. It uses word lists for nine drug classes (penicillins, cephalosporins, sulfonamides, NSAIDs, macrolides, fluoroquinolones, tetracyclines, paracetamol, opioids) with common Indian brand names, and one cross-reaction (penicillin and cephalosporin). It is not AI and not a drug-interaction database: it only reads Latin-script names, and no warning does not mean a medicine is safe. Warnings never block approval.

## Known limits

Overlapping speakers, medicine names, negation, accents, and missing audio may be transcribed incorrectly without a warning. Source links establish provenance only. Real-provider tests and clinician review are required before making accuracy claims.
