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

A pasted or dictated transcript is stored as one segment with an unknown speaker. Doctor attribution cannot be established from it, so assessments are flagged and doctor prescriptions are moved to "unclear" for the doctor to confirm.

The sample fixture path is separate and cannot process arbitrary transcripts. User-entered values and medication corrections are protected from regeneration.

## Known limits

Overlapping speakers, medicine names, negation, accents, and missing audio may be transcribed incorrectly without a warning. Source links establish provenance only. Real-provider tests and clinician review are required before making accuracy claims.
